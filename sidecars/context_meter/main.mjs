import { execFile, spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { SidecarApp, Response } from 'sidecar_sdk';

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const HOME = homedir();
const OS = platform();
const BRAIN_DIR = join(HOME, '.gemini', 'antigravity', 'brain');
const SUMMARY_DB = join(HOME, '.gemini', 'antigravity', 'conversation_summaries.db');
const PREF_PATH = join(__dirname, 'prefs.json');

const ALLOWED_MAX_TOKENS = new Set([250000, 200000, 1000000]);
const DEFAULT_MAX_TOKENS = 250000;
const WARN_PERCENT = 80;

const ALLOWED_EXTERNAL_HOSTS = new Set(['hooosberg.com', 'www.hooosberg.com', 'github.com']);

// 轻量缓存：文件大小与 mtime 未变化时免重复扫盘
const usageCache = new Map();

function loadPrefs() {
  const prefs = { meter_max_tokens: DEFAULT_MAX_TOKENS, lang: '' };
  try {
    if (existsSync(PREF_PATH)) {
      const parsed = JSON.parse(readFileSync(PREF_PATH, 'utf-8'));
      const n = Number(parsed?.meter_max_tokens);
      if (ALLOWED_MAX_TOKENS.has(n)) prefs.meter_max_tokens = n;
      if (parsed?.lang === 'zh' || parsed?.lang === 'en') prefs.lang = parsed.lang;
    }
  } catch {
    // ignore
  }
  return prefs;
}

function savePrefs(patch) {
  const next = loadPrefs();
  if (patch?.meter_max_tokens !== undefined) {
    const n = Number(patch.meter_max_tokens);
    if (ALLOWED_MAX_TOKENS.has(n)) next.meter_max_tokens = n;
  }
  if (patch?.lang === 'zh' || patch?.lang === 'en') {
    next.lang = patch.lang;
  }
  writeFileSync(PREF_PATH, JSON.stringify(next, null, 2) + '\n', 'utf-8');
  return next;
}

function writeClipboardNative(text) {
  return new Promise((resolve, reject) => {
    let cmd = '/usr/bin/pbcopy';
    let args = [];
    if (OS === 'win32') {
      cmd = 'clip';
    } else if (OS !== 'darwin') {
      cmd = 'xclip';
      args = ['-selection', 'clipboard'];
    }
    const child = spawn(cmd, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let errText = '';
    child.stderr.on('data', (chunk) => { errText += chunk.toString('utf-8'); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(errText.trim() || `${cmd} exited with ${code}`));
    });
    child.stdin.end(text, 'utf-8');
  });
}

function openExternalUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('无效链接');
  }
  if (parsed.protocol !== 'https:' || !ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname)) {
    throw new Error('不在允许打开的白名单域名内');
  }
  const safeUrl = parsed.toString();
  if (OS === 'darwin') {
    return execFileAsync('/usr/bin/open', [safeUrl], { timeout: 3000 });
  }
  if (OS === 'win32') {
    return execFileAsync('cmd', ['/c', 'start', '', safeUrl], { timeout: 3000 });
  }
  return execFileAsync('xdg-open', [safeUrl], { timeout: 3000 });
}

async function queryConversationMeta(cid) {
  if (!cid || !existsSync(SUMMARY_DB)) return null;
  const safeId = String(cid).replace(/[^a-zA-Z0-9-]/g, '');
  if (!safeId) return null;
  const sql = `
    SELECT conversation_id, title, preview, project_id, step_count, not_fully_idle, last_modified_time
    FROM conversation_summaries
    WHERE conversation_id = '${safeId}'
    LIMIT 1;
  `;
  try {
    const { stdout } = await execFileAsync('sqlite3', ['-readonly', '-cmd', '.timeout 1200', '-json', SUMMARY_DB, sql], {
      timeout: 2500,
    });
    const trimmed = (stdout || '').trim();
    if (!trimmed) return null;
    const rows = JSON.parse(trimmed);
    return rows[0] || null;
  } catch {
    return null;
  }
}

async function queryLatestConversationId() {
  if (!existsSync(SUMMARY_DB)) return '';
  const sql = `
    SELECT conversation_id
    FROM conversation_summaries
    WHERE (parent_conversation_id = '' OR parent_conversation_id IS NULL) AND nesting_depth = 0
    ORDER BY last_modified_time DESC
    LIMIT 1;
  `;
  try {
    const { stdout } = await execFileAsync('sqlite3', ['-readonly', '-cmd', '.timeout 1200', '-json', SUMMARY_DB, sql], {
      timeout: 2000,
    });
    const rows = JSON.parse((stdout || '').trim() || '[]');
    return rows[0]?.conversation_id || '';
  } catch {
    return '';
  }
}

function readTailBytes(filePath, fileSize, maxBytes) {
  const readLen = Math.min(fileSize, maxBytes);
  const buf = Buffer.allocUnsafe(readLen);
  let fd = null;
  try {
    fd = openSync(filePath, 'r');
    readSync(fd, buf, 0, readLen, Math.max(0, fileSize - readLen));
    return buf.toString('utf-8');
  } catch {
    return '';
  } finally {
    if (fd !== null) {
      try { closeSync(fd); } catch {}
    }
  }
}

function parseTailUsageText(text) {
  if (!text) return null;
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line || !line.includes('"input_tokens"')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.input_tokens !== undefined) {
        const inp = Number(obj.input_tokens || 0);
        const cr = Number(obj.cache_read_tokens || 0);
        const out = Number(obj.output_tokens || 0);
        const total = inp + cr;
        if (total > 0) {
          return {
            inputTokens: inp,
            cacheReadTokens: cr,
            outputTokens: out,
            totalTokens: total,
            cacheRatio: Math.round((cr / total) * 1000) / 10,
            stepIndex: Number(obj.step_index || 0),
            model: String(obj.model || ''),
          };
        }
      }
    } catch {
      // skip partial first line or malformed line
    }
  }
  return null;
}

// 阶梯尾部扫描：避免大工具输出超过 128KB 时找不到 input_tokens 导致水位闪回 0%
function readTranscriptUsage(cid) {
  const transcriptPath = join(BRAIN_DIR, cid, '.system_generated', 'logs', 'transcript.jsonl');
  if (!existsSync(transcriptPath)) return { usage: null, mtimeMs: 0, idleSec: 999 };
  let stat;
  try {
    stat = statSync(transcriptPath);
  } catch {
    return { usage: null, mtimeMs: 0, idleSec: 999 };
  }

  const idleSec = Math.max(0, Math.round((Date.now() - stat.mtimeMs) / 1000));
  if (!stat.size) return { usage: null, mtimeMs: stat.mtimeMs, idleSec };

  const cached = usageCache.get(cid);
  if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) {
    return { usage: cached.usage, mtimeMs: stat.mtimeMs, idleSec };
  }

  const windows = [131072, 524288, 2097152, 8388608];
  let usage = null;
  for (const win of windows) {
    const text = readTailBytes(transcriptPath, stat.size, win);
    usage = parseTailUsageText(text);
    if (usage || stat.size <= win) break;
  }

  if (!usage && cached?.usage) {
    usage = cached.usage;
  }

  usageCache.set(cid, { size: stat.size, mtimeMs: stat.mtimeMs, usage });
  if (usageCache.size > 32) {
    const oldestKey = usageCache.keys().next().value;
    usageCache.delete(oldestKey);
  }
  return { usage, mtimeMs: stat.mtimeMs, idleSec };
}

function smartTruncate(text, maxLen) {
  const s = String(text || '').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  const lastBreak = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('。'), cut.lastIndexOf('. '), cut.lastIndexOf('；'));
  if (lastBreak > Math.floor(maxLen * 0.6)) {
    return cut.slice(0, lastBreak + 1).trim() + '\n…';
  }
  return cut.trim() + '…';
}

function cleanUserRequest(raw) {
  const s = String(raw || '');
  const m = s.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  const body = m ? m[1] : s.replace(/<ADDITIONAL_METADATA>[\s\S]*$/i, '').replace(/<[^>]+>/g, ' ');
  return body.replace(/\s+/g, ' ').trim();
}

function formatModelName(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const cleaned = s
    .replace(/-tiered-(xhigh|high|medium|low)$/i, '')
    .replace(/-(xhigh|high|medium|low|preview)$/i, '');
  return cleaned
    .split(/[-_]+/)
    .filter(Boolean)
    .map((p) => (p.length <= 2 && /^\d/.test(p) ? p : p[0].toUpperCase() + p.slice(1)))
    .join(' ');
}

function extractHandoffBrief(cid, title, lang = 'zh') {
  const transcriptPath = join(BRAIN_DIR, cid, '.system_generated', 'logs', 'transcript.jsonl');
  let tailText = '';
  if (existsSync(transcriptPath)) {
    try {
      const stat = statSync(transcriptPath);
      if (stat.size > 0) {
        tailText = readTailBytes(transcriptPath, stat.size, 1048576);
      }
    } catch {
      // ignore
    }
  }

  const recentUsers = [];
  const seenUsers = new Set();
  let lastAssistant = '';

  if (tailText) {
    const lines = tailText.split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (!line || line[0] !== '{') continue;
      try {
        const obj = JSON.parse(line);
        const type = obj.type || '';
        const source = obj.source || '';
        const role = obj.role || '';
        const content = String(obj.content || obj.text || obj.message || '').trim();
        if (!content) continue;

        const isAssistant =
          (type === 'PLANNER_RESPONSE' && source === 'MODEL') ||
          role === 'assistant' ||
          role === 'model';
        if (!lastAssistant && isAssistant) {
          lastAssistant = smartTruncate(content, 1800);
        }

        const isUser =
          (type === 'USER_INPUT' && source === 'USER_EXPLICIT') ||
          role === 'user' ||
          role === 'user_message';
        if (isUser && recentUsers.length < 3) {
          const clean = cleanUserRequest(content);
          if (clean && clean !== '/compact' && !seenUsers.has(clean)) {
            seenUsers.add(clean);
            recentUsers.push(smartTruncate(clean, 260));
          }
        }
      } catch {
        // skip partial or malformed line
      }
      if (recentUsers.length >= 3 && lastAssistant) break;
    }
  }

  recentUsers.reverse();

  if (lang === 'en') {
    const lines = [
      `Please seamlessly continue from the previous conversation ("${title}", ID: ${cid}), switched here to reset context and save quota.`,
      '',
      '### Recent User Requests',
      ...(recentUsers.length ? recentUsers.map((u, idx) => `${idx + 1}. ${u}`) : ['(No user request extracted)']),
    ];
    if (lastAssistant) {
      lines.push('', '### Latest Progress', lastAssistant);
    }
    lines.push(
      '',
      'Note: This handoff brief already covers the needed context. Confirm takeover in 2 sentences and wait for my next instruction. **Do not read the old transcript.jsonl** to keep this new session lightweight.'
    );
    return lines.join('\n');
  }

  const lines = [
    `请无缝续接上一个对话（原会话「${title}」，ID: ${cid}，因上下文接近上限已切到本新对话以节省额度）。`,
    '',
    '### 上一对话最近诉求',
    ...(recentUsers.length ? recentUsers.map((u, idx) => `${idx + 1}. ${u}`) : ['（暂未提取到用户诉求）']),
  ];
  if (lastAssistant) {
    lines.push('', '### 上一对话最新进展', lastAssistant);
  }
  lines.push(
    '',
    '注意：以上摘要已完整包含上下文，请直接基于以上内容用 2 句话确认你已接手并等待我下达下一步指令；**不要再去读取原会话的 transcript.jsonl**（避免白白占用新对话的上下文额度）。'
  );
  return lines.join('\n');
}

const app = new SidecarApp();

app.page('/', () => new Response(readFileSync(join(__dirname, 'index.html'), 'utf-8'), {
  contentType: 'text/html; charset=utf-8',
  headers: { 'Cache-Control': 'no-store' },
}));

app.api('/styles.css', () => new Response(readFileSync(join(__dirname, 'styles.css'), 'utf-8'), {
  contentType: 'text/css; charset=utf-8',
  headers: { 'Cache-Control': 'no-store' },
}), 'GET');

app.api('/app.js', () => new Response(readFileSync(join(__dirname, 'app.js'), 'utf-8'), {
  contentType: 'application/javascript; charset=utf-8',
  headers: { 'Cache-Control': 'no-store' },
}), 'GET');

app.api('/api/current', async (data) => {
  const prefs = loadPrefs();
  const maxTokens = prefs.meter_max_tokens;
  let cid = String(data?.conversationId || '').trim();
  if (!cid) cid = await queryLatestConversationId();
  if (!cid) {
    return { ok: true, empty: true, maxTokens, warnPercent: WARN_PERCENT, lang: prefs.lang };
  }

  const [meta, transcript] = await Promise.all([
    queryConversationMeta(cid),
    Promise.resolve(readTranscriptUsage(cid)),
  ]);
  const usage = transcript.usage;

  const totalTokens = usage?.totalTokens || 0;
  const percent = Math.round((totalTokens / maxTokens) * 1000) / 10;
  const running = Boolean(meta?.not_fully_idle) || transcript.idleSec < 4;

  let level = 'green';
  if (percent >= 92) level = 'red';
  else if (percent >= WARN_PERCENT) level = 'orange';
  else if (percent >= 60) level = 'yellow';

  const title =
    (meta?.title || '').trim() ||
    (meta?.preview || '').trim().slice(0, 36) ||
    `Session #${cid.slice(0, 8)}`;

  return {
    ok: true,
    empty: false,
    conversationId: cid,
    title,
    model: formatModelName(usage?.model),
    running,
    idleSec: transcript.idleSec,
    totalTokens,
    inputTokens: usage?.inputTokens || 0,
    cacheReadTokens: usage?.cacheReadTokens || 0,
    outputTokens: usage?.outputTokens || 0,
    cacheRatio: usage?.cacheRatio ?? 100,
    stepCount: Number(meta?.step_count || usage?.stepIndex || 0),
    maxTokens,
    warnPercent: WARN_PERCENT,
    percent,
    level,
    lang: prefs.lang,
  };
}, 'GET');

app.api('/api/prefs', async (data) => {
  try {
    const saved = savePrefs({
      meter_max_tokens: data?.maxTokens,
      lang: data?.lang,
    });
    return { ok: true, maxTokens: saved.meter_max_tokens, lang: saved.lang };
  } catch (err) {
    return { ok: false, error: err?.message || '保存偏好失败' };
  }
}, 'POST');

// 兼容旧调用路径
app.api('/api/max-tokens', async (data) => {
  try {
    const saved = savePrefs({ meter_max_tokens: data?.maxTokens });
    return { ok: true, maxTokens: saved.meter_max_tokens };
  } catch (err) {
    return { ok: false, error: err?.message || '保存额度基准失败' };
  }
}, 'POST');

app.api('/api/copy-compact', async () => {
  try {
    await writeClipboardNative('/compact');
    return { ok: true, text: '/compact' };
  } catch (err) {
    return { ok: false, error: err?.message || '写入系统剪贴板失败' };
  }
}, 'POST');

app.api('/api/open-url', async (data) => {
  try {
    await openExternalUrl(data?.url);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || '打开链接失败' };
  }
}, 'POST');

app.api('/api/handoff', async (data) => {
  try {
    const cid = String(data?.conversationId || '').trim();
    const lang = data?.lang === 'en' ? 'en' : 'zh';
    const meta = await queryConversationMeta(cid);
    let projectId = String(data?.projectId || meta?.project_id || '').trim() || undefined;
    if (!projectId && cid) {
      try {
        const remote = app.getConversationMetadata(cid);
        const metaEvent = remote?.response?.conversationMetadata || remote?.response?.conversation_metadata;
        projectId = metaEvent?.metadata?.projectId || metaEvent?.metadata?.project_id || undefined;
      } catch {
        // ignore metadata fallback error
      }
    }
    const title = (meta?.title || data?.title || '').trim() || `Session #${cid.slice(0, 8)}`;
    const prompt = extractHandoffBrief(cid, title, lang);
    const res = app.startConversation(prompt, { model: 'pro', projectId });
    const newCid =
      res?.conversationId ||
      res?.conversation_id ||
      res?.response?.conversationId ||
      res?.response?.conversation_id ||
      '';
    return { ok: true, newConversationId: newCid, projectId: projectId || '' };
  } catch (err) {
    return { ok: false, error: err?.message || '创建交接新对话失败' };
  }
}, 'POST');

app.run();
