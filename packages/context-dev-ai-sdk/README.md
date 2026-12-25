# @evensurface/context-dev-ai-sdk

An independently maintained TypeScript integration for Context.dev and Vercel AI SDK. Its
initial goal is to provide native, type-safe web search and webpage scraping tools using the
official Context.dev SDK.

The project is in early development and is not an official Context.dev or Vercel package.

The package requires Node.js 22.12 or newer and AI SDK 7.1.20 or later in the 7.x series.
If your project checks third-party declarations, install `@types/node` and
`@types/json-schema` for the AI SDK types. Include `node` in `compilerOptions.types`
when your TypeScript configuration uses an explicit types list or disables automatic inclusion.

## Web search

```ts
import { contextSearch } from "@evensurface/context-dev-ai-sdk"

const search = contextSearch({
  searchOptions: {
    limit: 5,
    index: { includeDomains: ["typescriptlang.org"], highlights: {} },
  },
})
```

Register `search` in the AI SDK `tools` object. `contextSearch()` searches the web with a default
limit of five results. Set `clientOptions` for native Context.dev client settings such as `apiKey`,
`timeout`, and `maxRetries`. Context.dev resolves `CONTEXT_DEV_API_KEY` and applies its own client
defaults. To cancel a search, pass `abortSignal` to the AI SDK call.

## Webpage scraping

```ts
import { contextScrape } from "@evensurface/context-dev-ai-sdk"

const scrape = contextScrape({
  scrapeOptions: {
    formats: { markdown: true, html: true, json: true },
    jsonParams: {
      schema: {
        type: "object",
        properties: { heading: { type: "string" } },
        required: ["heading"],
      },
    },
  },
  maxCharacters: 20_000,
})
```

Register `scrape` in the AI SDK `tools` object. The tool input is `{ url }`, where `url`
is a public HTTP or HTTPS URL. Configure the output formats in `scrapeOptions.formats`.
Omit `formats` for Markdown only. An explicit selection must enable at least one of
`markdown`, `html`, and `json`. JSON extraction requires a Context.dev API key and
`scrapeOptions.jsonParams.schema`, a JSON Schema describing a top-level object.
Context.dev performs the extraction and accepts optional `jsonParams.instructions`.

The result contains the final `url`, an optional `title`, and an entry for each enabled format.

- Successful Markdown and HTML entries contain `{ success: true, data, truncated }`.
  Read the default Markdown text from `result.markdown.data` after checking
  `result.markdown?.success`. The positive integer `maxCharacters` limits each of Markdown
  and HTML to 20,000 Unicode code points by default.
- A successful JSON entry contains `{ success: true, data }` and Context.dev's
  `isTruncated` flag when present. The tool preserves the structured data regardless of
  `maxCharacters`.
- A failed format contains `{ success: false, error_code }`. Partial failures return
  successful results alongside those errors. If every enabled format fails, the tool throws
  an error listing the failed formats and their codes.

Main-content filtering is on by default. Set `scrapeOptions.sharedParams.mainContentOnly`
to `false` to disable it. Tool creation rejects unsupported `sharedParams` properties,
including browser actions, authenticated profiles, custom website headers, and custom proxies.
Set `clientOptions` for native Context.dev client settings and
`scrapeOptions` for Markdown settings, filtering, cache freshness, access policies, tags,
deadlines, and zero data retention. Pass `abortSignal` to the AI SDK call to cancel a scrape.

## Documentation

- [Context.dev documentation](https://docs.context.dev)
- [Context.dev integration guide for Vercel AI SDK](https://docs.context.dev/integrations/vercel-ai-sdk)
- [Vercel AI SDK documentation](https://ai-sdk.dev/docs)
