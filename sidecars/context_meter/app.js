const el = (id) => document.getElementById(id);

const sidecar = window.sidecar || null;
const boundCid = sidecar?.conversationId || new URLSearchParams(window.location.search).get('conversationId') || '';

const MAX_TIERS = [250000, 200000, 1000000];

const I18N = {
  zh: {
    waiting: '等待对话开始…',
    loading: '正在读取当前对话…',
    running: '运行中',
    levels: {
      green: '安全',
      yellow: '接近警戒',
      orange: '建议压缩',
      red: '近强制压缩',
    },
    markLabel: (pct, cap) => `警戒线 ${pct}% (${cap})`,
    maxTitle: '点击切换窗口额度上限（250K / 200K / 1M）',
    cache: '缓存',
    input: '新算',
    steps: '步数',
    handoffBtn: '⚡ 摘要开新对话',
    copyBtn: '复制 /compact',
    copiedBtn: '✓ 已复制',
    copyTitle: '复制 /compact 到剪贴板',
    hintNoChat: '暂未检测到当前对话，请先发送一条消息',
    hintHandoffBusy: '正在提炼当前进度并创建干净的新对话…',
    hintHandoffSwitch: (t) => `✓ 已于 ${t} 创建 0 Token 新对话并自动切换`,
    hintHandoffCreated: (t) => `✓ 已于 ${t} 在左侧栏创建带摘要的新对话`,
    hintHandoffErr: (msg) => `开新对话失败：${msg || '请稍后重试'}`,
    hintCopied: '✓ 已复制 /compact — 点一下左侧输入框，按 ⌘V 回车即可压缩',
    hintCopyErr: '复制失败，请直接在聊天输入框输入 /compact',
    hintMaxSwitched: (cap) => `已切换窗口基准为 ${cap}`,
    hintMaxErr: '切换窗口基准失败',
    hintReconnect: '正在重新连接本地监控服务…',
    tipsSummary: '💡 为什么过 200K 掉额特别快？省额小知识',
    tipsItems: [
      '<strong>量价双杀（200K 门槛）</strong>：对话越长每轮重复送出的 Token 越多；更关键的是 Pro 模型一过 <strong>200K</strong> 触发长上下文阶梯，单价与缓存价最高直接<strong>翻倍</strong>，逼近 ~256K 还会被强压打碎缓存。',
      '<strong>手动监控（用本插件）</strong>：盯紧 <strong>80% (200K)</strong> 橙线，阶段完成后直接点「摘要开新对话」真清零，或复制 <code>/compact</code> 原地瘦身。',
      '<strong>系统级优化（两者要配合）</strong>：同对话别中途切模型（保 95%+ 缓存）、读大文件分段、终端少拼复杂管道，配合系统规则才能把 5 小时额度池用到极致。',
    ],
    guideLink: '📖 查看系统性优化 + 手动防烧完整教程 ↗',
    articleShort: '省额教程',
    langSwitch: 'EN',
  },
  en: {
    waiting: 'Waiting for conversation…',
    loading: 'Loading current session…',
    running: 'Active',
    levels: {
      green: 'Safe',
      yellow: 'Caution',
      orange: 'Compact Now',
      red: 'Near Auto-Cap',
    },
    markLabel: (pct, cap) => `Alert ${pct}% (${cap})`,
    maxTitle: 'Click to cycle ceiling (250K / 200K / 1M)',
    cache: 'Cache',
    input: 'New',
    steps: 'Steps',
    handoffBtn: '⚡ New Chat w/ Brief',
    copyBtn: 'Copy /compact',
    copiedBtn: '✓ Copied',
    copyTitle: 'Copy /compact to clipboard',
    hintNoChat: 'No active conversation detected yet.',
    hintHandoffBusy: 'Extracting brief and opening a clean 0-token chat…',
    hintHandoffSwitch: (t) => `✓ Fresh 0-token chat created & switched at ${t}`,
    hintHandoffCreated: (t) => `✓ Fresh chat with brief created in sidebar at ${t}`,
    hintHandoffErr: (msg) => `Handoff failed: ${msg || 'please retry'}`,
    hintCopied: '✓ Copied /compact — click chat input and press ⌘V + Enter',
    hintCopyErr: 'Copy failed — please type /compact in the chat box',
    hintMaxSwitched: (cap) => `Ceiling switched to ${cap}`,
    hintMaxErr: 'Failed to switch ceiling',
    hintReconnect: 'Reconnecting to local monitor…',
    tipsSummary: '💡 Why quota drains fast past 200K? Tips',
    tipsItems: [
      '<strong>Double Hit Past 200K</strong>: Longer threads resend more tokens every turn, AND Pro models cross the <strong>200K</strong> long-context pricing tier (up to <strong>2x</strong> input & cache cost). Near ~256K, forced compaction also breaks KV cache.',
      '<strong>Manual Control (This Plugin)</strong>: Watch the <strong>80% (200K)</strong> orange line. Click "New Chat w/ Brief" at natural milestones or copy <code>/compact</code> to trim in place.',
      '<strong>System Optimization (Use Both)</strong>: Avoid mid-chat model switching (keeps 95%+ cache hit), read large files in chunks, and pair this monitor with Harness rules for max quota mileage.',
    ],
    guideLink: '📖 Full Quota Drain Fix & Harness Guide ↗',
    articleShort: 'Quota Guide',
    langSwitch: '中',
  },
};

let currentLang = /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
let langSyncedFromServer = false;
let currentData = null;
let polling = false;
let hintTimer = null;
let copyResetTimer = null;

function t() {
  return I18N[currentLang] || I18N.zh;
}

function applyStaticTexts() {
  const dict = t();
  document.documentElement.lang = currentLang === 'en' ? 'en' : 'zh-CN';
  el('lblCache').textContent = dict.cache;
  el('lblInput').textContent = dict.input;
  el('lblSteps').textContent = dict.steps;
  el('handoffBtn').textContent = dict.handoffBtn;
  if (!el('copyBtn').classList.contains('copied')) {
    el('copyBtn').textContent = dict.copyBtn;
  }
  el('copyBtn').title = dict.copyTitle;
  el('maxCycleBtn').title = dict.maxTitle;
  el('tipsSummaryText').textContent = dict.tipsSummary;
  el('tipsList').innerHTML = dict.tipsItems.map((item) => `<li>${item}</li>`).join('');
  el('guideLink').textContent = dict.guideLink;
  el('articleShortLink').textContent = dict.articleShort;
  el('langBtn').textContent = dict.langSwitch;
}

function parseRgb(str) {
  if (!str) return null;
  const s = String(str).trim();
  const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  return null;
}

function syncTheme() {
  const rootStyle = getComputedStyle(document.documentElement);
  const hostBg = rootStyle.getPropertyValue('--background').trim();
  const rgb = parseRgb(hostBg);
  if (rgb) {
    const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    document.documentElement.setAttribute('data-theme', lum < 128 ? 'dark' : 'light');
    return;
  }
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
}

window.addEventListener('message', (event) => {
  if (event.data?.type === 'theme-change') {
    setTimeout(syncTheme, 20);
  }
});
syncTheme();
applyStaticTexts();

function fmtK(n) {
  if (!n) return '0K';
  if (n >= 1000000) return `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 2)}M`;
  return `${(n / 1000).toFixed(1)}K`;
}

function fmtCap(n) {
  if (n >= 1000000) return `${Math.round(n / 1000000)}M`;
  return `${Math.round(n / 1000)}K`;
}

function setHint(text, tone = '', clearAfterMs = 0) {
  const hint = el('actionHint');
  hint.textContent = text;
  hint.className = tone ? `status-hint ${tone}` : 'status-hint';
  clearTimeout(hintTimer);
  if (clearAfterMs > 0) {
    hintTimer = setTimeout(() => {
      hint.textContent = '';
      hint.className = 'status-hint';
    }, clearAfterMs);
  }
}

async function apiFetch(path, opts) {
  if (sidecar?.fetch) return sidecar.fetch(path, opts);
  return fetch(path, opts);
}

function render(data) {
  if (!data || !data.ok) return;
  currentData = data;
  syncTheme();

  if (!langSyncedFromServer && (data.lang === 'zh' || data.lang === 'en')) {
    currentLang = data.lang;
    langSyncedFromServer = true;
    applyStaticTexts();
  }

  const dict = t();
  const maxTokens = data.maxTokens || 250000;
  const warnPercent = data.warnPercent || 80;
  const warnTokens = Math.round((maxTokens * warnPercent) / 100);

  el('maxCycleBtn').textContent = fmtCap(maxTokens);
  el('barMark').style.left = `${Math.min(98, warnPercent)}%`;
  el('markLabel').textContent = dict.markLabel(warnPercent, fmtCap(warnTokens));

  if (data.empty) {
    el('chatTitle').textContent = dict.waiting;
    el('modelName').textContent = '';
    el('pctText').textContent = '0%';
    el('tokUsed').textContent = '0K';
    el('barFill').style.width = '0%';
    el('cacheVal').textContent = '—';
    el('inputVal').textContent = '—';
    el('stepVal').textContent = '—';
    return;
  }

  el('chatTitle').textContent = data.title;
  el('modelName').textContent = data.model || '';
  el('stateDot').classList.toggle('running', Boolean(data.running));

  const levelText = dict.levels[data.level] || dict.levels.green;
  const pill = el('levelPill');
  pill.textContent = data.running ? `${levelText} · ${dict.running}` : levelText;
  pill.className = `pill ${data.level}`;

  const panel = el('mainPanel');
  panel.classList.remove('level-green', 'level-yellow', 'level-orange', 'level-red');
  panel.classList.add(`level-${data.level}`);

  el('pctText').textContent = `${Math.round(data.percent)}%`;
  el('tokUsed').textContent = fmtK(data.totalTokens);

  const fill = el('barFill');
  fill.style.width = `${data.totalTokens > 0 ? Math.min(100, Math.max(1, data.percent)) : 0}%`;
  fill.className = `bar-fill ${data.level}`;

  el('cacheVal').textContent = data.totalTokens > 0 ? `${data.cacheRatio}%` : '—';
  el('inputVal').textContent = data.totalTokens > 0 ? fmtK(data.inputTokens) : '—';
  el('stepVal').textContent = data.stepCount ? String(data.stepCount) : '—';

  const btn = el('handoffBtn');
  btn.classList.remove('urgent', 'danger');
  if (data.level === 'red') btn.classList.add('danger');
  else if (data.level === 'orange') btn.classList.add('urgent');
}

async function poll() {
  if (polling) return;
  polling = true;
  try {
    const q = boundCid ? `?conversationId=${encodeURIComponent(boundCid)}` : '';
    const res = await apiFetch(`/api/current${q}`, { cache: 'no-store' });
    const data = await res.json();
    render(data);
  } catch {
    setHint(t().hintReconnect, '', 3000);
  } finally {
    polling = false;
  }
}

async function doHandoff() {
  const dict = t();
  const cid = boundCid || currentData?.conversationId;
  if (!cid) {
    setHint(dict.hintNoChat, 'err', 3500);
    return;
  }

  const btn = el('handoffBtn');
  btn.disabled = true;
  setHint(dict.hintHandoffBusy);

  try {
    const res = await apiFetch('/api/handoff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId: cid,
        title: currentData?.title || '',
        lang: currentLang,
      }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || 'failed');

    const timeStr = new Date().toTimeString().slice(0, 8);
    if (out.newConversationId && sidecar?.ui?.toggleConversation) {
      setHint(dict.hintHandoffSwitch(timeStr), 'ok', 6000);
      sidecar.ui.toggleConversation(out.newConversationId);
    } else {
      setHint(dict.hintHandoffCreated(timeStr), 'ok', 6000);
    }
  } catch (err) {
    setHint(dict.hintHandoffErr(err?.message), 'err', 5000);
  } finally {
    btn.disabled = false;
  }
}

function fallbackBrowserCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

async function doCopyCompact() {
  const dict = t();
  const btn = el('copyBtn');
  btn.disabled = true;
  let copied = false;

  try {
    const res = await apiFetch('/api/copy-compact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const out = await res.json();
    copied = Boolean(out?.ok);
  } catch {
    copied = false;
  }

  if (!copied) {
    try {
      await navigator.clipboard.writeText('/compact');
      copied = true;
    } catch {
      copied = fallbackBrowserCopy('/compact');
    }
  }

  btn.disabled = false;

  if (copied) {
    clearTimeout(copyResetTimer);
    btn.textContent = dict.copiedBtn;
    btn.classList.add('copied');
    setHint(dict.hintCopied, 'ok', 6000);
    copyResetTimer = setTimeout(() => {
      btn.textContent = t().copyBtn;
      btn.classList.remove('copied');
    }, 2200);
  } else {
    setHint(dict.hintCopyErr, 'err', 4500);
  }
}

async function cycleMaxTokens() {
  const dict = t();
  const cur = currentData?.maxTokens || 250000;
  const idx = MAX_TIERS.indexOf(cur);
  const next = MAX_TIERS[(idx + 1) % MAX_TIERS.length];
  try {
    const res = await apiFetch('/api/prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxTokens: next }),
    });
    const out = await res.json();
    if (out?.ok) {
      setHint(dict.hintMaxSwitched(fmtCap(out.maxTokens)), 'ok', 2500);
      await poll();
    }
  } catch {
    setHint(dict.hintMaxErr, 'err', 2500);
  }
}

async function toggleLanguage() {
  currentLang = currentLang === 'zh' ? 'en' : 'zh';
  langSyncedFromServer = true;
  applyStaticTexts();
  if (currentData) render(currentData);
  try {
    await apiFetch('/api/prefs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: currentLang }),
    });
  } catch {
    // ignore
  }
}

// 通过后端原生打开外链，彻底避免 sidecar iframe 拦截 target="_blank"
document.querySelectorAll('.ext-link').forEach((link) => {
  link.addEventListener('click', async (e) => {
    e.preventDefault();
    const url = link.getAttribute('href');
    if (!url) return;
    try {
      const res = await apiFetch('/api/open-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const out = await res.json();
      if (!out?.ok) window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  });
});

el('handoffBtn').addEventListener('click', doHandoff);
el('copyBtn').addEventListener('click', doCopyCompact);
el('maxCycleBtn').addEventListener('click', cycleMaxTokens);
el('langBtn').addEventListener('click', toggleLanguage);

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) poll();
});
window.addEventListener('focus', poll);

poll();
setInterval(poll, 1500);
