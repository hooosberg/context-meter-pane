# Context Meter · 上下文水位仪

> **Antigravity 极简实时上下文水位监测插件（中 / EN）** —— 盯紧 **200K 费率翻倍红线**，0 模型 Token 消耗，一键摘要开新对话真清零。
>
> **Minimalist live context watermark monitor for Google Antigravity (ZH / EN)** — Watch the **200K pricing cliff** in real time with zero extra model token cost.

[简体中文](#-为什么-google-antigravity-的额度掉得这么快) · [English](#english-version) · [作者官网 hooosberg.com](https://hooosberg.com/) · [GitHub @hooosberg](https://github.com/hooosberg) · [📖 完整省额视频教程](https://hooosberg.com/blog/video-antigravity-quota-drain-fix-harness-guide/?kind=video)

---

## 🔥 为什么 Google Antigravity 的额度掉得这么快？

很多人在用 Google Antigravity 时都有同感：**明明没聊几句，5 小时额度甚至一周额度怎么瞬间见底了？**

核心原因并不是你打字太多，而是 Antigravity 背后有一个极容易踩中的 **「上下文量价双杀」陷阱**：

| 水位区间 | 背后到底发生了什么？ | 对额度的真实杀伤力 |
|---|---|---|
| **0 ~ 150K（绿区）** | 开局系统规则 + 工具清单自带 ~20K 底噪；只要不中途切模型，KV 缓存命中率可达 **95%~98%** | ✅ **最省额度**，单轮新算极低 |
| **150K ~ 200K（黄区）** | Agent 每轮读大文件、跑终端输出都会把内容滚雪球般塞进历史上下文 | ⚠️ **量在快速变大**，建议阶段收尾 |
| **> 200K（橙区 · 关键红线）** | **量价双杀触发！** ① 上下文更长，每轮重复送出的 Token 体积更大（**量变贵**）；② Google Pro 档模型在 **200K** 设有长上下文阶梯门槛，越线后输入单价与缓存读取单价最高直接**翻倍**（例如标准 \$2 → \$4 / 1M，缓存 \$0.20 → \$0.40 / 1M，输出 \$12 → \$18 / 1M）（**单价也翻倍**） | 🚨 **双倍放血**，5 小时额度池会急速蒸发 |
| **~256K（红区 · 官方天花板）** | Antigravity 客户端活跃工作天花板约 **256K**；逼近上限会被官方**突袭强制自动压缩**，不仅可能压丢计划细节，还会直接打碎高命中 KV 缓存前缀 | 💥 **缓存击穿 + 计划丢失** |

### 🛡️ 终极解法：系统性优化 + 手动实时监测（两者必须配合）

只靠自觉记不住当前聊了多少 Token，只装插件不调系统习惯又会不断被隐形重审/切模型击穿缓存。**最佳组合是双管齐下**：

1. **手动实时监测（本插件）**：把黑盒上下文变成右侧栏实时仪表盘，默认按 Antigravity 实际工作天花板 **250K** 满格、在 **80%（200K 阶梯红线）** 画出醒目警戒线——到点一键 **`⚡ 摘要开新对话`**（0 额外模型消耗提取交接摘要、秒开 0 Token 新窗口）或一键复制 **`/compact`** 原地压缩。
2. **系统性优化（Harness 规则与防烧配置）**：同一会话不中途切模型、大文件分段读取、精简终端管道防止后台隐形重审、配置 `.antigravityignore` 等完整体系。

👉 **强烈建议配合阅读作者完整深度视频与图文配置指南**：
**[Google Antigravity 额度骤降修复与系统性优化指南（hooosberg.com）](https://hooosberg.com/blog/video-antigravity-quota-drain-fix-harness-guide/?kind=video)**

---

## ⚡ 零门槛安装：直接把链接丢给 AI 自己装！

你完全不需要懂命令行。只需要把本仓库链接复制发给 **Antigravity 里的 AI**，或者把下载好的压缩包/文件夹直接拖进聊天框，发送下面这段话，**AI 会自动帮你装好并启用**：

```text
请帮我安装并启用这个 Antigravity 插件：https://github.com/hooosberg/context-meter-pane
步骤：
1. 将仓库下载或复制到 ~/.gemini/config/plugins/context-meter-pane
2. 确保插件处于启用状态并验证 sidecar 正常运行
3. 完成后给我输出打开「上下文水位仪」侧边栏的快捷入口
```

<details>
<summary>手动终端安装（2 行命令）</summary>

```bash
git clone https://github.com/hooosberg/context-meter-pane.git ~/.gemini/config/plugins/context-meter-pane
```

完成后重启 Antigravity，或在聊天中直接让 AI 打开「上下文水位仪」侧边栏即可。

</details>

---

## ✨ 精巧特性一览

- **精准实时监测（0 模型 Token 消耗）**：直接只读本地 `transcript.jsonl` 与会话摘要库，采用阶梯尾部扫描（`128KB → 8MB`）与文件修改时间缓存，大工具输出也绝不闪回 `0%`。
- **科学水位标尺**：默认 **`250K` 满格 + `80% (200K)` 警戒线**，右上角额度芯片支持轻点循环切换 **`250K / 200K / 1M`**，同时展示当前运行模型、缓存命中率、本轮新算与步数。
- **两个真正好用的核心动作**：
  - **`⚡ 摘要开新对话`**：零模型消耗从本地日志尾部提取最近诉求与最新进展，调用官方接口开启 0 Token 干净新对话并自动切换过去，彻底清零上下文。
  - **`复制 /compact`**：后端原生调用系统剪贴板（macOS `pbcopy` / Windows `clip` / Linux `xclip`），彻底解决 iframe 剪贴板权限静默失效问题，点击即复制，输入框 `⌘V + 回车` 即可原地压缩。
- **内置可折叠省额小知识 + 中英双语 + 绝对高对比度**：根据宿主背景真实 RGB 亮度自动切换深/浅高对比配色，一键切换中文 / English。
- **100% 本地隐私安全**：纯本地运行，不上传任何聊天内容，不采集任何遥测数据。

---

## 👤 作者与更多工具

- **作者主页**：[hooosberg.com](https://hooosberg.com/)
- **GitHub**：[@hooosberg](https://github.com/hooosberg)
- **Antigravity 额度优化完整教程**：[系统性优化 + 手动防烧深度指南](https://hooosberg.com/blog/video-antigravity-quota-drain-fix-harness-guide/?kind=video)

---

# English Version

### Why Does Google Antigravity Burn Through Your Quota So Fast?

Even when you only send a few messages, agentic tool calls (reading large files, command outputs, web searches) rapidly snowball your context length. Worse yet, crossing **200K tokens** triggers a **Double Hit**:

1. **Volume Growth**: Every turn re-sends the accumulated conversation + tool payloads.
2. **Price Tier Jump (200K Cliff)**: Pro-tier Gemini models impose a long-context pricing boundary at **200K tokens** — crossing it can **double input & prompt-cache rates** (e.g. \$2 → \$4 / 1M input, \$0.20 → \$0.40 / 1M cache read, \$12 → \$18 / 1M output), rapidly draining your 5-hour / weekly quota pool.
3. **~256K Auto-Compaction & Cache Busting**: Antigravity enforces an active client ceiling around ~256K. Hitting automatic compaction (or switching models mid-chat) shatters your 95%+ KV cache prefix.

**Best practice = Manual Monitor (this plugin) + System-Level Harness Optimization**:
- Watch the **80% (200K)** alert line right in your side pane, then click **`⚡ New Chat w/ Brief`** (zero extra model cost to spin up a clean 0-token handoff thread) or **`Copy /compact`**.
- Pair it with full Harness discipline (no mid-chat model switching, chunked file reads, clean shell commands). See the complete walkthrough here: **[Antigravity Quota Drain Fix & Harness Guide](https://hooosberg.com/blog/video-antigravity-quota-drain-fix-harness-guide/?kind=video)**.

### ⚡ 1-Click Install (Just Paste the Link to Antigravity AI)

Paste this prompt directly into any Antigravity chat — your AI will install and activate the plugin automatically:

```text
Please install and enable this Antigravity plugin for me: https://github.com/hooosberg/context-meter-pane
Steps:
1. Clone or copy it to ~/.gemini/config/plugins/context-meter-pane
2. Make sure the plugin is enabled and its sidecar is running
3. Give me the quick pill link to open the Context Meter side pane
```

Or install manually via terminal:

```bash
git clone https://github.com/hooosberg/context-meter-pane.git ~/.gemini/config/plugins/context-meter-pane
```

### ✨ Highlights

- **Zero Token Overhead**: Reads local `transcript.jsonl` tails with adaptive windowing (`128KB → 8MB`) and mtime caching — never drops to `0%` after large tool outputs.
- **Calibrated Scale**: Defaults to **`250K` ceiling + `80% (200K)` alert line** (click the ceiling chip anytime to cycle `250K / 200K / 1M`), plus live model name, cache hit rate, new tokens, and step count.
- **Two Sharp Actions**: **`⚡ New Chat w/ Brief`** (auto-extracts a clean handoff summary & switches to a fresh 0-token chat) and **`Copy /compact`** (native OS clipboard write, bypassing iframe clipboard restrictions).
- **Bilingual (ZH / EN) & Auto High-Contrast Theme**: Automatically reads host RGB luminance to guarantee crisp dark/light readability, with a built-in collapsible quota-saving cheat sheet.

### Author

- **Website**: [hooosberg.com](https://hooosberg.com/)
- **GitHub**: [@hooosberg](https://github.com/hooosberg)
- **Full Quota Optimization Guide**: [hooosberg.com/blog/video-antigravity-quota-drain-fix-harness-guide](https://hooosberg.com/blog/video-antigravity-quota-drain-fix-harness-guide/?kind=video)
