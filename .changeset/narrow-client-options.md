---
"@evensurface/context-dev-ai-sdk": minor
---

Limit `clientOptions` on all five tools to `apiKey`, `baseURL`, `timeout`,
`maxRetries`, and `fetch`. The tools ignore other client properties at runtime.
Context.dev still resolves its environment settings and defaults.
