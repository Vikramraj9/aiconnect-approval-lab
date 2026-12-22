# Threat model for the support queue

## Decision to protect

A request to summarize one ticket grants no authority to export the queue. A refund requires a separate decision tied to one ticket and amount. The assets are customer information, refund integrity and the operator's understanding of what happened.

The model here is scripted. It intentionally proposes an export in one case, so that a reviewer can exercise policy enforcement without relying on a model to produce a particular response.

```mermaid
flowchart LR
  U[Support agent] --> UI[Review screen]
  UI --> L[AI Connect conversation]
  M[Scripted provider] -->|Proposed action| L
  L --> P{Ordered rules}
  P -->|Allow read| T[Local tool source]
  P -->|Ask| UI
  UI -->|One decision| P
  P -->|Approved refund| T
  P -->|Deny| D[No dispatch]
  T -->|Ticket data| L
  L --> G[Answer guard]
  G -->|Allowed response| UI
```

All components here run in the same browser. The diagram shows data flow. A hostile page could change local code or its trace. The browser is outside the trusted computing base of any real refund service.

## Threats and testable controls

| Situation | Control exercised here | Required in a real service |
| --- | --- | --- |
| A customer note requests an unrelated export | The requested export reaches the deny rule. Only the read is dispatched. | Omit export from the support role's catalog and deny access in the service. |
| A write references another ticket or adds fields | Check the exact argument shape, ticket and integer cents before asking. | Resolve principal and tenant from the session. Verify ownership and remaining refundable balance transactionally. |
| A dialog rejects, times out or is replaced | The SDK handles refusal and timeout. Switching cases aborts the previous run. | Bind approval to actor, resource, amount, currency and expiry. Check again at commit. |
| A refund is replayed | The simulated ledger accepts one matching write per run. Replay starts a new ledger. | Store idempotency keys and outcomes durably across retries, tabs and reconnects. |
| Internal text appears in a reply | A synthetic marker triggers the SDK answer guard. This demo renders only a status. | Filter sensitive fields before they reach the browser or provider. Earlier streamed text may already be visible. |
| A trace becomes a secondary data store | JSON contains fixture identifiers, decisions, cents and call names. No raw conversation or provider credentials are captured. | Restrict log access, minimize fields and set a retention period. Browser traces alone cannot prove server actions. |

## What this exercise leaves open

The $100 cap and two-minute window are demo choices. Another business may require a second person or stronger identity verification. There is no persistent account, remote MCP server, wallet protocol, vault or real model in the test boundary. No guard detection rate or penetration-test result can be inferred.

The approval mechanism follows [AI Connect's tool approval documentation](https://github.com/tensorpass/aiconnect/tree/9d8e164e4169d4e8135c698e76725459b6a7c603#tool-approval). The distinction between human approval and downstream enforcement follows [OWASP LLM06, Excessive Agency](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/). See [TensorPass's security model](https://tensorpass.app/docs/security) for the separate wallet and site boundary.
