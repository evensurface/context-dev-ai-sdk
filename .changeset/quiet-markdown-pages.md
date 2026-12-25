---
"@evensurface/context-dev-ai-sdk": minor
---

Add `contextScrape()` and `ContextScrapeOptions` for reading public HTTP and HTTPS webpages in
the Vercel AI SDK. The tool defaults to Markdown and supports HTML and schema-based JSON
extraction. It enables main-content filtering by default, applies a configurable 20,000-code-point
limit to each text format, and reports success or failure for each requested format. It rejects
unsupported shared parameters at tool creation.
