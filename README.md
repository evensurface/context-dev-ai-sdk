# context-dev-ai-sdk

`@evensurface/context-dev-ai-sdk` is an independently maintained TypeScript integration for
Context.dev and Vercel AI SDK. It provides native, type-safe tools for web search, webpage
scraping, website mapping, Markdown crawling, and file parsing using the official Context.dev SDK.

See the [package README](packages/context-dev-ai-sdk/README.md) for usage examples for
`contextSearch()`, `contextScrape()`, `contextMap()`, `contextCrawl()`, and `contextParse()`.

All five tools accept `apiKey`, `baseURL`, `timeout`, `maxRetries`, and `fetch` through
`clientOptions`. Context.dev resolves environment settings and defaults.

`contextParse()` converts an application-provided `File` of up to 50 MiB into Markdown
using developer-configured parsing options. See [document parsing](packages/context-dev-ai-sdk/README.md#document-parsing).

The project is in early development and is not an official Context.dev or Vercel package.

## Documentation

- [Context.dev documentation](https://docs.context.dev)
- [Context.dev integration guide for Vercel AI SDK](https://docs.context.dev/integrations/vercel-ai-sdk)
- [Vercel AI SDK documentation](https://ai-sdk.dev/docs)

## Development

Use Node.js 22.18+ within the 22.x release line, or Node.js 24.11+, and pnpm 11.15.0.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm typecheck
pnpm test
pnpm build
```

After building, run `pnpm run pack`, then pass the tarball path printed by that command to
`npm run test:package -- <tarball>`. This installs the tarball in separate npm and pnpm
consumers and checks ESM, CommonJS, and declaration generation for all five tools.

To publish a release, add a changeset with `pnpm changeset`, then run `pnpm version-packages` and `pnpm release` after the version bump has been committed.

## License

MIT
