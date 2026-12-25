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

## Documentation

- [Context.dev documentation](https://docs.context.dev)
- [Context.dev integration guide for Vercel AI SDK](https://docs.context.dev/integrations/vercel-ai-sdk)
- [Vercel AI SDK documentation](https://ai-sdk.dev/docs)
