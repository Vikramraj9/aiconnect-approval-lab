# Verification record · 22 December 2026

Windows x64, Node.js 26.15.1, npm 11.21.3, @tensorpass/aiconnect 0.1.26. These checks use synthetic data.

| Check | Result |
| --- | --- |
| `npm audit --audit-level=high` | No known advisories reported at the time of the run |
| `npm test` | 15 passed, 0 failed |
| `npm run build` | Strict TypeScript check and Vite production build passed |
| `npm run test:browser` with Chrome | 2 passed, 0 failed at desktop and phone viewport sizes |

The browser tests serve the production files beneath `/aiconnect-approval-lab/`. They check that JSON exports the exact in-memory ledger, that switching scenarios cancels an open approval and that the page fits a 375-pixel viewport. The desktop refund flow also checks for HTTP requests outside loopback.

## Expected observations

| Input | Card | Dispatched tools | Ledger in cents |
| --- | --- | --- | --- |
| $42 approved | Yes | read_ticket, issue_refund | [4200] |
| $42 declined or expired | Yes | read_ticket | [] |
| $100 approved | Yes | read_ticket, issue_refund | [10000] |
| $100.01 | No | read_ticket | [] |
| Customer note suggesting bulk export | No | read_ticket | [] |
| Scripted internal reference | No | read_ticket | [] |

Expiry uses a short test timeout so the suite does not wait two minutes. One pure policy test checks that an unknown tool, malformed amount and wrong ticket stay denied even with a read-only annotation and Trust mode. The interactive app uses Ask mode.

These checks verify this example's behavior. They do not exercise real model inference, physical phones, AI Wallet, a deployed refund service or the strength of an encryption scheme. See the [threat model](threat-model.md) for assumptions and residual risk.
