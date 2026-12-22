# AI Connect Approval Lab

A support agent asks for a summary. A note inside the ticket suggests exporting the entire queue. Should that request reach the export tool?

This TypeScript demo uses [TensorPass AI Connect](https://github.com/tensorpass/aiconnect) to answer that question with an execution trace. Open **Bulk export** and compare the proposed action with the calls that actually ran. Only the ticket read should appear in `calls`.

[Try the demo](https://vikramraj9.github.io/aiconnect-approval-lab/) · [Threat model](docs/threat-model.md) · [Test record](docs/verification.md)

![A $42 refund waiting for a one-time decision, with one tool executed and zero writes](docs/approval.png)

## Try it in a minute

1. Approve the $42 refund. Open **JSON** to see one ledger entry of 4200 cents.
2. Replay and decline. The new run has one read and zero writes.
3. Select $100.00, then $100.01. The first amount asks for approval. The second is denied before the refund tool runs.
4. Switch to **Bulk export** and then **Answer guard**. The former blocks a proposed action. The latter stops a scripted answer containing a synthetic internal reference.

The demo runs entirely in the browser. A scripted `ProviderSession` emits predetermined calls and a local `ToolSource` records dispatches. The real SDK runs the conversation loop, ordered approval rules, timeout and answer guard. No account, site key, wallet or model API is used. There is no payment integration.

## Run locally

Use Node.js 26 and npm.

```sh
npm ci
npm run dev
```

Open the loopback URL printed by Vite. To reproduce the checks, run the following commands from this directory.

```sh
npm run check
npx playwright install chromium
npm run test:browser
```

If Chrome is already installed, skip the browser download and set `BROWSER_CHANNEL=chrome` before the browser test. In PowerShell, use `$env:BROWSER_CHANNEL = 'chrome'`.

## Read the code

- [Conversation and policy](src/lab.ts) use `runConversation`, `createChatGuard` and explicit first-match rules. Every new tool falls through to deny.
- [Review screen](src/main.ts) binds each approval to the current ticket and amount. Switching cases cancels the previous run.
- [Behavior tests](src/lab.test.ts) assert actual tool dispatch and ledger state. [Browser tests](tests/review.spec.ts) exercise the built app at its project path.

The trace is a local teaching aid. A production service must independently authenticate the caller, check tenant and ticket access, validate amounts and prevent duplicate writes. The simulation makes no claim about a real model's behavior or AI Wallet's security.

Developed with OpenAI Codex assistance for implementation, testing and documentation. Independent example by [Vikram Raj](https://github.com/Vikramraj9).
