# DI Skills Hub — 多 KOL 圆桌推演（x402 链上微支付版）

**Decentralized Intelligence LTD（[di.xyz](https://di.xyz)）** 官方 AI Agent Skills 与流式 MCP Server 仓库。

将 **DI Event Engine 多角色圆桌推演** 直接装进你的 AI 对话软件：通过 **Binance Agentic Wallet（`baw`）** 完成 `0.01 U`（BNB Smart Chain 免 Gas）链上按次微支付，无需注册或配置任何 API Key，实时流式输出 **3 位 KOL 两轮思考推理与交锋辩论**，并同步生成 **结构化 Markdown 情报报告 + 1200×H DI 黑金分享简报长图（PNG）**。

---

## 一、快速安装（一行命令）

> **前置准备**：本机已安装 **Node.js ≥ 18**，且已安装并扫码登录 **Binance Agentic Wallet**（钱包在 **BNB Smart Chain** 上持有至少 `0.01` `USDT` / `USDC` / `U`，支付 Gas 由 Facilitator 全额赞助，不扣 BNB）。
> 若尚未安装币安钱包 Skill，先执行：
> ```bash
> npx skills add binance/binance-skills-hub --skill binance-agentic-wallet -g
> npm install -g @binance/agentic-wallet
> ```
> 然后对你的 AI 说：**`Sign in to my Agentic Wallet`** 并用币安 App 扫码确认。

### 一键安装 DI 圆桌推演 Skill

```bash
npx skills add Decentralized-Intelligence-LTD/di-skills-hub --skill di-roundtable -g
```

该命令会自动检测并安装到本机已有的 AI 客户端（支持 **Antigravity、Claude Code、Codex、VS Code、Cursor、Windsurf、OpenClaw** 等 20+ 工具，兼容 macOS / Windows / Linux）。

---

## 二、使用方式

安装完成后，直接在 AI 聊天窗口输入你想推演的议题即可，例如：

- `帮我做一次圆桌推演：俄乌战争对比特币会有什么后果？`
- `用 phyrexni, krugermacro, lukegromen 推演美联储利率路径对下季度加密流动性的影响，并生成 DI 简报图`
- `看看目前有哪些宏观或 DeFi 赛道的 KOL 可以参与圆桌`（免费查询 239 位 KOL 目录，不扣费）

### 交互流程与资金安全护栏

1. **免费预检与强制二次确认**：AI 先向服务端发起 `x402` 报价预检，展示本次扣费金额（`0.01 USDT`）、代币合约地址与收款地址，**必须经你明确确认后才会签名扣款**（首次使用 Permit2 会自动完成一次免 Gas 授权，后续秒级直结）。
2. **实时流式推理与交锋**：结算完成后立即逐字流式输出每位 KOL 的 `💭 思考推理` 与 `🎙️ 圆桌发言`（第一轮独立判断 + 第二轮交叉互评），并提供专属黑金实时直播页链接。
3. **图文双交付**：直接输出完整 Markdown 情报简报（核心判断、角色观点、圆桌共识、关键分歧、短中长期推演、观测信号、证伪条件与核验信源）以及 **1200×H DI 黑金圆桌情报简报长图（线上链接 + 本地 PNG 文件）**。

---

## 三、跨平台适配与 MCP 挂载指南（含豆包 / WorkBuddy / VS Code）

本仓库**零第三方 npm 运行时依赖**，同时提供通用 Skill 与双模流式 **MCP Server**（`mcp/server.mjs`）：

| AI 客户端 | 推荐接入方式 | 实时流式呈现形态 |
|---|---|---|
| **Claude Code / Codex** | `npx skills add Decentralized-Intelligence-LTD/di-skills-hub --skill di-roundtable -g` | 终端无缓冲实时逐字输出 `💭 思考推理` + `🎙️ 圆桌发言` + 自动保存 PNG |
| **Antigravity** | 上述 `npx skills add`（或克隆至 `~/.gemini/config/plugins/di-roundtable`） | 对话气泡内嵌实时圆桌直播卡片（`ui://di-roundtable/live.html`）+ 终端流 + PNG |
| **VS Code（Copilot / Cline / Roo）** | 上述 `npx skills add` 或配置 `.vscode/mcp.json` | SEP-1865 内嵌实时卡片 + MCP `notifications/progress` 实时滚动 + PNG |
| **豆包（Doubao / Trae）** | 在 MCP 设置挂载下方 `mcp/server.mjs`（或导入 Skill） | MCP `notifications/progress` 实时推送发言流 + 可自动弹出黑金实时直播页 + 原生 PNG |
| **腾讯 WorkBuddy** | 导入 Skill 或在 MCP 设置挂载下方 `mcp/server.mjs` | MCP `notifications/progress` 实时状态流 + 实时直播页链接 + Markdown 报告与 PNG |

### 通用 MCP Server 配置（适用于豆包 / WorkBuddy / VS Code / Claude Desktop）

如需通过 MCP 方式挂载，先克隆本仓库：

```bash
git clone https://github.com/Decentralized-Intelligence-LTD/di-skills-hub.git
```

在客户端的 `mcpServers` 配置文件中加入（无需 `npm install`，将路径替换为本机实际路径）：

```json
{
  "mcpServers": {
    "di-roundtable": {
      "command": "node",
      "args": ["/path/to/di-skills-hub/mcp/server.mjs"]
    }
  }
}
```

---

## 四、目录结构

- [`skills/di-roundtable/SKILL.md`](skills/di-roundtable/SKILL.md)：Agent Skill 规范与二次确认安全护栏
- [`skills/di-roundtable/scripts/di-roundtable.mjs`](skills/di-roundtable/scripts/di-roundtable.mjs)：零依赖跨平台流式 CLI（`kols` / `preview` / `execute` / `stream` / `status`）
- [`mcp/server.mjs`](mcp/server.mjs) + [`mcp/ui-live-app.html`](mcp/ui-live-app.html)：通用流式 stdio MCP Server（同时支持标准 `notifications/progress` 与 SEP-1865 内嵌实时 UI 卡片）
- [`LICENSE`](LICENSE)：MIT 开源协议
