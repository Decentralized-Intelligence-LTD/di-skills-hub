---
name: di-roundtable
description: |
  Run a multi-KOL AI roundtable simulation (DI Event Engine) with real-time streaming of KOL reasoning & speeches and x402 micropayment (0.01 U on BSC via Binance Agentic Wallet `baw`), returning both a structured intelligence report in Markdown and the 1200xH DI dark-gold Intelligence Brief share card PNG.
  Use when the user asks to simulate / deduce / roundtable a Web3, crypto, macro, DeFi, or market event ("推演", "圆桌推演", "DI 推演", "多 KOL 推演", "event engine", "roundtable simulation", "生成 DI 简报图").
metadata:
  author: decentralized-intelligence
  version: '0.0.1'
  requires:
    bins:
      - node
      - baw
---

# DI Roundtable Simulation Skill (`di-roundtable`)

Runs a 3-KOL two-round roundtable simulation (`decompose → round1 → round2 → StructuredReportV2`) over HTTP `x402 v2` micropayments (`0.01 USDT / USDC / U` on BNB Smart Chain `eip155:56`, gas sponsored), **streaming every KOL's live reasoning (`💭 思考推理`) and roundtable debate (`🎙️ 圆桌发言`) token-by-token**, and outputs:

1. **Live Streaming Roundtable Reasoning & Debate** (real-time stdout token stream + hosted dark-gold live web board `live_url`)
2. **Structured Intelligence Report** (Markdown: Core Judgment, 3 KOL Perspectives, Consensus, Key Divergences, Stage Impacts, Catalysts, Risks & Verified Sources)
3. **DI Intelligence Brief Share Image** (`1200×H` dark-gold PNG card — both hosted HTTPS URL and saved local `.png` file)

---

## Prerequisites

1. **Node.js ≥ 18** (`node -v`, works on macOS, Windows, and Linux)
2. **Binance Agentic Wallet CLI (`baw`)** installed and signed in (`baw wallet status --json` → `CONNECTED`), holding at least `0.01` `USDT`, `USDC`, or `U` on **BSC (`eip155:56`)**.
   - If `baw` is not installed yet:
     ```bash
     npx skills add binance/binance-skills-hub --skill binance-agentic-wallet -g
     npm install -g @binance/agentic-wallet
     ```

---

## Two-Step Paid Streaming Simulation Workflow

Locate `scripts/di-roundtable.mjs` relative to this `SKILL.md` file directory (`<SKILL_DIR>/scripts/di-roundtable.mjs`).

> **Tip for MCP App UI hosts (Antigravity / VS Code)**: If the `di-roundtable` MCP server is connected (`di_start_live_card` / `di_execute_roundtable`), prefer calling **`di_start_live_card`** after confirmation so the inline `ui://di-roundtable/live.html` card renders directly inside the chat bubble and streams every KOL's reasoning, debate, and final PNG card live on screen! Otherwise use the CLI commands below.

### Step 1: Preview x402 Payment (No charge, no signature)

```bash
node "<SKILL_DIR>/scripts/di-roundtable.mjs" preview \
  --question "<user question>" \
  [--kols "handle1,handle2,handle3"] \
  [--lang zh|en]
```

### Step 2: Show Payment Details & Get Explicit User Confirmation

Before signing or paying, **always show the user** and wait for a clear affirmative confirmation (`"yes"`, `"confirm"`, `"确认"`), unless the user explicitly instructed to skip confirmation in their own message:

- **Resource URL**: `https://api.eurybia.xyz/v1/x402/runs`
- **Network**: BNB Smart Chain (`eip155:56`)
- **Amount**: `0.01` + token symbol + **full token contract address** (e.g. `0.01 USDT` `0x55d398326f99059fF775485246999027B3197955`, raw units `10000000000000000`)
- **Recipient (`payTo`)**: full `0x...` address from the option
- **Permit2 Approval**: whether a one-time gas-sponsored Permit2 approval transaction will be sent (`needApproveFirst`)

### Step 3: Execute with Real-Time Token Streaming

Once confirmed, run `execute` **without** `--json` so live `[💭 思考推理]` and `[🎙️ 圆桌发言]` tokens stream unbuffered to the terminal/tool output in real time (pass `--open-live` in desktop GUI environments like Doubao / WorkBuddy if the host hides terminal stdout, so the live dark-gold browser board pops open automatically):

```bash
node "<SKILL_DIR>/scripts/di-roundtable.mjs" execute \
  --payment-id "<paymentId>" \
  --selected-index <index> \
  --idempotency-key "<idempotencyKey>" \
  --question "<exact same question>" \
  [--kols "handle1,handle2,handle3"] \
  [--lang zh|en] \
  [--out-image "./di-brief.png"] \
  [--open-live]
```

### Step 4: Present Final Report & Share Image

1. Present the final structured **Markdown** intelligence report in your reply.
2. Embed / link the DI Intelligence Brief share image (`Share Image URL` + local saved `Local PNG File`), the `Live Viewer URL`, and the BSC settlement `txHash`.

---

## Additional Commands

```bash
# Browse 239 KOL personas & tracks (free)
node "<SKILL_DIR>/scripts/di-roundtable.mjs" kols [--track "<track>"] [--limit 30]

# Stream / replay an active or completed run live in terminal (free)
node "<SKILL_DIR>/scripts/di-roundtable.mjs" stream --run-id "<run_id>" [--out-image "./di-brief.png"]

# Fetch JSON snapshot & PNG of a paid run (free)
node "<SKILL_DIR>/scripts/di-roundtable.mjs" status --run-id "<run_id>" [--out-image "./di-brief.png"]
```
