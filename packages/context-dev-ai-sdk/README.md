# @evensurface/context-dev-ai-sdk

An independently maintained TypeScript integration for Context.dev and Vercel AI SDK. It
provides native, type-safe tools for web search, webpage scraping, website mapping,
Markdown crawling, and file parsing using the official Context.dev SDK.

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
    index: { includeDomains: ["typescriptlang.org"] },
  },
})
```

Register `search` in the AI SDK `tools` object. The model supplies `{ query }`. The default
limit is five results. Pass `abortSignal` to the AI SDK call to cancel a search.

You can try this example without a key. [Keyless web search](https://docs.context.dev/keyless)
is rate limited and supports up to 10 results with `includeDomains`, `excludeDomains`, `date`,
and `languages` filters. For production or advanced options such as highlights, more than
10 results, or swarm deduplication, set `CONTEXT_DEV_API_KEY` or `clientOptions.apiKey`.
Set `searchOptions.index.highlights` to `{}` for relevant passages. [Highlights cost
extra](https://docs.context.dev/api-reference/web-scraping/search).

All five tools accept native client settings such as `timeout`, `maxRetries`, and
`defaultHeaders` through `clientOptions`. Configure the tools before registering them.
Changes to request parameters after construction do not affect existing tools.
Keep query strings and fragments out of the API base URL. The tools reserve
`fetchOptions.body`, `headers`, `method`, and `signal` for the generated request.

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

## Website mapping

```ts
import { contextMap } from "@evensurface/context-dev-ai-sdk"

const map = contextMap({
  mapOptions: {
    maxLinks: 20,
    urlRegex: "/docs/",
  },
})
```

Register `map` in the AI SDK `tools` object. The tool input is `{ domain }`, where
`domain` is a bare domain such as `example.com` or `docs.example.com`. Mapping requires
a Context.dev API key, which the SDK reads from `CONTEXT_DEV_API_KEY` or `clientOptions.apiKey`.
Pass `abortSignal` to the AI SDK call to cancel mapping.

The result contains the normalized `domain`, a `urls` array with optional titles and
descriptions, and Context.dev's `partial` flag when present. A true `partial` means the
request reached its deadline and Context.dev returned the results it had found so far.

`mapOptions.maxLinks` caps the number of returned URLs. It defaults to 20 for tool calls
and accepts integers from 1 to 100,000. Developer options include `urlRegex`,
`excludeUrlRegex`, `includeSubdomains`, `sitemapUrl`, and `search` for topic ranking.
`search` adds one Context.dev credit. Set `maxAgeMs`, `policies`, `tags`, `timeoutOpts`, or
`zdr` to use Context.dev's corresponding request settings. Set mapping request parameters
through `mapOptions`. The tool rejects `clientOptions.defaultQuery`.
See the [Context.dev Map API reference](https://docs.context.dev/api-reference/web-scraping/map).

## Website crawling

```ts
import { contextCrawl } from "@evensurface/context-dev-ai-sdk"

const crawl = contextCrawl({
  crawlOptions: {
    maxPages: 5,
    maxDepth: 1,
    urlRegex: "/docs/",
    timeoutOpts: { milliseconds: 20_000, behavior: "return-partial" },
  },
  maxCharacters: 20_000,
})
```

Register `crawl` in the AI SDK `tools` object. The tool input is `{ url }`, a public
HTTP or HTTPS start URL. Crawl requires a Context.dev API key, which the SDK reads
from `CONTEXT_DEV_API_KEY` or `clientOptions.apiKey`. Pass `abortSignal` to the AI SDK
call to cancel the request.

Context.dev's synchronous crawl returns Markdown. `crawlOptions.maxPages` defaults to
five and accepts integers from 1 to 500. Main-content filtering is on by default.
Set `crawlOptions.useMainContentOnly` to `false` to disable it. Other developer options
cover crawl scope, Markdown extraction, PDF handling, cache freshness, access policies,
deadlines, tags, and zero data retention.

The tool returns `results` with Markdown and compact page metadata, including source
and final URLs, title, crawl depth, HTTP status, and success. Read
`results[i].metadata.success` before using that page's Markdown. Failed pages retain
their metadata and any native `error_code`. The top-level `metadata` contains crawl
counters, and `partial` preserves Context.dev's deadline status when present.
Request-level failures propagate as SDK errors.

`maxCharacters` is a positive integer that caps the total Markdown across the crawl
at 20,000 Unicode code points by default. Pages share the budget in response order.
A page's `truncated` flag indicates that its Markdown was shortened. Page metadata
is still available after the Markdown budget is exhausted.

Set crawl parameters through `crawlOptions`. The tool rejects `clientOptions.defaultQuery`,
query strings and fragments in the API base URL, and `fetchOptions` overrides for
`body`, `headers`, `method`, and `signal`. Use `clientOptions.defaultHeaders` for API headers.
See the [Context.dev Crawl API reference](https://docs.context.dev/api-reference/web-scraping/crawl).

## Document parsing

```ts
import { contextParse } from "@evensurface/context-dev-ai-sdk"

const parse = contextParse({
  file: uploadedFile,
  parseOptions: { extension: "pdf", ocr: true },
})
```

Register `parse` in the AI SDK `tools` object. The model calls the tool with `{}`.
Supply a non-empty Web API `File` from your application, such as a validated form
upload, up to 50 MiB (52,428,800 bytes). If your application starts with bytes, use
`toFile` from `context.dev` to create the `File` before registering the tool.

The Context.dev SDK sends the original bytes as `application/octet-stream`. Set
`parseOptions.extension` to the known format as a hint, especially for ambiguous
files such as CSV. Context.dev handles file identification and conversion. Supported
formats include PDF, Word, Excel, PowerPoint, HTML, archives such as WARC, text,
source code, and images. [Context.dev supported formats](https://docs.context.dev/parse/formats)

`ContextParseOptions` accepts these developer-controlled `parseOptions`.

| Option | Purpose |
| --- | --- |
| `extension` | File format hint, such as `pdf`, `docx`, `csv`, or `png` |
| `ocr`, `forceOcr` | Read scanned pages or images, or force OCR across PDF pages |
| `pdf` | Select a PDF page range with `{ start, end }`, using one-based page numbers |
| `includeNumberedPages` | Add original PDF page markers to the Markdown |
| `describeFigures` | Describe figures in PDFs |
| `includeImages`, `includeLinks` | Control image references and link URLs in the Markdown |
| `shortenBase64Images` | Shorten inline image data |
| `useMainContentOnly` | Extract main content from HTML-like files |
| `tags` | Label the request for usage and logs |
| `zdr` | Set zero data retention to `"enabled"` or `"disabled"`, subject to organization support |

Parse requires a Context.dev API key from `CONTEXT_DEV_API_KEY` or
`clientOptions.apiKey`. Calling Parse consumes credits, and OCR and figure
descriptions can add per-page charges. Pass `abortSignal` to the AI SDK call to
cancel the request. Context.dev SDK errors propagate to the AI SDK.

The tool returns `{ markdown, type, truncated }`. The `type` is the format Context.dev
used to parse the file. `maxCharacters` is a positive integer that defaults to 20,000
Unicode code points. `truncated` indicates that the tool shortened the returned Markdown.

Set parse parameters through `parseOptions`. The tool rejects `clientOptions.defaultQuery`,
query strings and fragments in the API base URL, and `fetchOptions` overrides for
`body`, `headers`, `method`, and `signal`. Use `clientOptions.defaultHeaders` for API headers.
[Context.dev Parse API reference](https://docs.context.dev/api-reference/utility/parse)

## Documentation

- [Context.dev documentation](https://docs.context.dev)
- [Context.dev integration guide for Vercel AI SDK](https://docs.context.dev/integrations/vercel-ai-sdk)
- [Vercel AI SDK documentation](https://ai-sdk.dev/docs)
