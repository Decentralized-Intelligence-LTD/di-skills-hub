# di-skills-hub 协作指南（L2）

- **定位**：Decentralized Intelligence（`https://api.di.xyz` / `https://docs.di.xyz`）官方公开 AI Agent Skill 与轻量 stdio MCP Server 仓库（`Decentralized-Intelligence-LTD/di-skills-hub`）。
- **架构约束**：
  - 所有网络请求统一指向 `https://api.di.xyz`（支持 `DI_API_BASE` 覆盖），严禁硬编码内部域名（如 `api.eurybia.xyz`）或任何 `di_live_*` 正式密钥。
  - 零第三方 npm 运行时依赖（纯 Node.js ≥ 18 ESM），CLI 与 MCP 共享 `skills/di-roundtable/scripts/di-roundtable.mjs` 中的核心请求、W3C SSE 解析与 `baw` / `purr` 双钱包 x402 安全校验逻辑。
  - 三通道接入：`DI_API_KEY` 直连、`x402`（`baw` 或 `purr` BSC/Base 两步确认微支付）、`--sandbox`（内置公开沙盒 `di_test_public` 零门槛体验）。
  - 资金安全护栏：所有 x402 扣费必须经过 `preview → 展示合约/收款地址并获用户显式确认 → execute`，且强制校验 `payTo` 与 `tokenAddress` 与 `originalAccept` 一致。
  - 严禁在未显式指定输出路径时往用户当前工作目录写入临时文件。
- **验收门禁**：每次修改后跑通 `node --test tests/smoke.test.mjs`，并实测 `version`、`kols --track macro`、`run --sandbox`（流式与 `--json`）、`preview` 错误/402 链路，以及 `mcp/server.mjs` JSON-RPC 握手、畸形帧容错与工具调用。
