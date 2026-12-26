
# Context.dev Tools for Vercel AI SDK

Use [Context.dev](https://context.dev) for web search, webpage scraping, website mapping and crawling, and document parsing in [Vercel AI SDK](https://ai-sdk.dev/docs) apps. This community-maintained TypeScript package provides tools you can pass directly to `generateText`.

## Installation

```bash
npm install @evensurface/context-dev-ai-sdk ai
```

```bash
pnpm add @evensurface/context-dev-ai-sdk ai
```

```bash
yarn add @evensurface/context-dev-ai-sdk ai
```

```bash
bun add @evensurface/context-dev-ai-sdk ai
```

**Requirements:** Node.js 22.12+ and AI SDK 7.x (>=7.1.20).

## Authentication

Get your [Context.dev API key](https://www.context.dev/dashboard/api-keys) and add it to your server environment.

```dotenv
CONTEXT_DEV_API_KEY=your_api_key
```

You can also provide an API key directly:

```ts
import { contextSearch } from "@evensurface/context-dev-ai-sdk"

const search = contextSearch({
  clientOptions: {
    apiKey: "your_api_key",
  },
})
```

Basic web search and Markdown or HTML scraping work without an API key, subject to [keyless usage limits](https://docs.context.dev/keyless).

Advanced features, including search highlights, JSON extraction, mapping, crawling, and document parsing, require authentication.

## Quickstart

Give your AI agent access to web search.

This example uses [Vercel AI Gateway](https://ai-sdk.dev/providers/ai-sdk-providers/ai-gateway). Set `AI_GATEWAY_API_KEY` to authenticate with your model.

```ts
import { generateText, isStepCount } from "ai"
import { contextSearch } from "@evensurface/context-dev-ai-sdk"

const { text } = await generateText({
  model: "openai/gpt-5-mini",
  tools: {
    search: contextSearch(),
  },
  stopWhen: isStepCount(3),
  prompt: "Find the latest Node.js LTS release and summarize what's new.",
})

console.log(text)
```

## Available tools

| Tool | Description | Keyless |
| --- | --- | --- |
| [`contextSearch`](#web-search) | Search the web for relevant sources | Basic search |
| [`contextScrape`](#webpage-scraping) | Extract Markdown, HTML, and structured JSON | Markdown and HTML |
| [`contextMap`](#website-mapping) | Discover URLs on a website | No |
| [`contextCrawl`](#website-crawling) | Crawl multiple webpages | No |
| [`contextParse`](#file-parsing) | Convert documents into Markdown | No |

## Web search

Search the web for relevant information and sources.

```ts
import { contextSearch } from "@evensurface/context-dev-ai-sdk"

const search = contextSearch({
  searchOptions: {
    limit: 5,
    index: {
      includeDomains: ["typescriptlang.org"],
    },
  },
})
```

The model supplies a search query of up to 500 characters after trimming.

Each result includes its title, URL, description, and publication date when available.

- Returns up to five results by default.
- Supports domain, language, and date filtering.
- Enable highlights with `searchOptions.index.highlights: {}` and an API key.

[Search API documentation](https://docs.context.dev/api-reference/web-scraping/search)

## Webpage scraping

Extract content from a public webpage in Markdown, HTML, or structured JSON.

### Markdown

```ts
import { contextScrape } from "@evensurface/context-dev-ai-sdk"

const scrape = contextScrape()
```

Markdown is the default output format.

### HTML

```ts
const scrape = contextScrape({
  scrapeOptions: {
    formats: { html: true },
  },
})
```

### Structured JSON

Provide a top-level object JSON Schema to extract structured information from a webpage. JSON extraction requires an API key.

```ts
const scrape = contextScrape({
  scrapeOptions: {
    formats: { markdown: true, html: true, json: true },
    jsonParams: {
      schema: {
        type: "object",
        properties: {
          heading: { type: "string" },
        },
        required: ["heading"],
      },
    },
  },
  maxCharacters: 12_000,
})
```

The model supplies a public HTTP or HTTPS URL.

The output includes the final URL, an optional page title, and a result for each requested format.

- Main-content filtering is enabled by default.
- Markdown and HTML are limited to 20,000 characters per format by default.
- Each format reports its own success or failure.
- Partial results are preserved when some formats succeed.
- The tool throws if all requested formats fail.

Check each format's `success` before accessing its `data`. Text results include a `truncated` flag, while JSON may include `isTruncated`.

To disable main-content filtering, set `scrapeOptions.sharedParams.mainContentOnly` to `false`.

[Scrape API documentation](https://docs.context.dev/api-reference/web-scraping/scrape)

## Website mapping

Discover URLs on a website, optionally filtering them by URL patterns or topic.

```ts
import { contextMap } from "@evensurface/context-dev-ai-sdk"

const map = contextMap({
  mapOptions: {
    maxLinks: 10,
    urlRegex: "/docs/",
    excludeUrlRegex: "/archive/",
  },
})
```

The model supplies a domain such as `docs.example.com`.

- Returns up to 20 URLs by default.
- Supports up to 100,000 links.
- Use `mapOptions.search` to rank URLs by topic.

The output includes the site domain, discovered URLs, optional titles and descriptions, and a `partial` flag when available.

[Map API documentation](https://docs.context.dev/api-reference/web-scraping/map)

## Website crawling

Crawl linked webpages and retrieve their content as Markdown.

```ts
import { contextCrawl } from "@evensurface/context-dev-ai-sdk"

const crawl = contextCrawl({
  crawlOptions: {
    maxPages: 5,
    maxDepth: 1,
    urlRegex: "/docs/",
    timeoutOpts: {
      milliseconds: 20_000,
      behavior: "return-partial",
    },
  },
  maxCharacters: 15_000,
})
```

The model supplies a public HTTP or HTTPS starting URL.

- Crawls up to five pages by default.
- Supports up to 500 pages.
- Main-content filtering is enabled by default.
- All pages share a Markdown output budget.

The output includes page results, crawl metadata, and an optional `partial` flag. Check each page's `metadata.success` before using its Markdown. The `truncated` flag identifies shortened content.

Set `crawlOptions.useMainContentOnly` to `false` to disable main-content filtering.

[Crawl API documentation](https://docs.context.dev/api-reference/web-scraping/crawl)

## File parsing

Convert an application-provided file into Markdown.

```ts
import { contextParse } from "@evensurface/context-dev-ai-sdk"

function createPdfTool(file: File) {
  return contextParse({
    file,
    parseOptions: {
      extension: "pdf",
      ocr: true,
    },
  })
}
```

Provide an existing, non-empty `File` of up to 50 MiB. The resulting tool can be invoked by the model with an empty input object.

For PDFs, you can configure:

- `pdf: { start, end }` — Select a one-based page range.
- `ocr` — Extract text from scanned content.
- `forceOcr` — Apply OCR to every selected page.
- `includeNumberedPages` — Include page markers.
- `describeFigures` — Generate descriptions of figures.

The output contains `markdown`, `type`, and `truncated`.

[Parse API documentation and supported formats](https://docs.context.dev/api-reference/utility/parse)

## Using multiple tools

Combine search and scraping to build an agent that discovers sources, reads webpages, and produces a cited answer.

```ts
import { generateText, isStepCount } from "ai"
import {
  contextSearch,
  contextScrape,
} from "@evensurface/context-dev-ai-sdk"

const { text } = await generateText({
  model: "openai/gpt-5-mini",
  tools: {
    search: contextSearch({
      searchOptions: { limit: 3 },
    }),
    scrape: contextScrape({
      maxCharacters: 8_000,
    }),
  },
  stopWhen: isStepCount(5),
  prompt: "Research how to run TypeScript directly in Node.js. Read the official documentation and cite your sources.",
})

console.log(text)
```

## Configuration

All tools accept shared client settings through `clientOptions`.

```ts
const search = contextSearch({
  clientOptions: {
    timeout: 30_000,
    maxRetries: 2,
  },
})
```

### Client options

These defaults are inherited from the [Context.dev TypeScript SDK](https://docs.context.dev/sdks/typescript).

| Option | Type | Default |
| --- | --- | --- |
| `apiKey` | `string \| null` | Environment or keyless |
| `baseURL` | `string` | `https://api.context.dev/v1` |
| `timeout` | `number` | `120_000` ms per attempt |
| `maxRetries` | `number` | `2` |
| `fetch` | `typeof fetch` | Runtime fetch |

- `apiKey` uses `CONTEXT_DEV_API_KEY` when omitted. Pass `null` to explicitly use keyless access.
- `baseURL` respects `CONTEXT_DEV_BASE_URL` when omitted. Custom base URLs must not contain query parameters or fragments.
- Tools support AI SDK cancellation and propagate native Context.dev errors.
- Use native `timeoutOpts` to configure server-side deadlines where supported.

### Output limits

Use `maxCharacters` to control the amount of text returned to the model.

| Tool | Default | Scope |
| --- | --- | --- |
| `contextScrape` | `20_000` | Per text format |
| `contextCrawl` | `20_000` | Across all crawled pages |
| `contextParse` | `20_000` | Per document |

Limits count Unicode code points and must be positive integers.

### TypeScript

Projects that check dependency declarations may need the following development dependencies for AI SDK types:

```bash
npm install -D @types/node @types/json-schema
```

For these examples, the additional types are optional when your project already uses `skipLibCheck`.

## Resources

- [Context.dev](https://context.dev)
- [Context.dev API documentation](https://docs.context.dev/api-reference)
- [Context.dev TypeScript SDK](https://docs.context.dev/sdks/typescript)
- [Vercel AI SDK](https://ai-sdk.dev/docs)

## Contributing

Contributions and feedback are welcome.

See the [repository](https://github.com/evensurface/context-dev-ai-sdk) for development instructions, or [open an issue](https://github.com/evensurface/context-dev-ai-sdk/issues).

## License

[MIT](https://opensource.org/license/mit)
