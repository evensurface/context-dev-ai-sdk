
# Context.dev Tools for Vercel AI SDK

Add Context.dev web search and webpage scraping to your Vercel AI SDK app. This community-maintained TypeScript package also maps and crawls websites and parses documents for AI agents.

[View @evensurface/context-dev-ai-sdk on npm](https://www.npmjs.com/package/@evensurface/context-dev-ai-sdk)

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

Add your [Context.dev API key](https://www.context.dev/dashboard/api-keys) to your environment:

```env
CONTEXT_DEV_API_KEY=your_api_key
```

You can get started without an API key using basic web search and Markdown or HTML scraping. See the [keyless usage limits](https://docs.context.dev/keyless).

To configure an API key directly, pass it through `clientOptions.apiKey`.

## Quickstart

Import a tool, add it to your AI SDK application, and let the model decide when to use it.

```ts
import { generateText, isStepCount } from "ai"
import { contextSearch } from "@evensurface/context-dev-ai-sdk"

const { text } = await generateText({
  model: "openai/gpt-5-mini",
  tools: {
    search: contextSearch(),
  },
  stopWhen: isStepCount(3),
  prompt: "What are the latest features in TypeScript? Include sources.",
})

console.log(text)
```

This example uses [Vercel AI Gateway](https://ai-sdk.dev/providers/ai-sdk-providers/ai-gateway) and requires `AI_GATEWAY_API_KEY`. You can also use a compatible AI SDK model provider of your choice.

## Tools

| Tool | Description | Keyless |
| --- | --- | --- |
| [`contextSearch`](packages/context-dev-ai-sdk/README.md#web-search) | Find relevant information across the web | Basic search |
| [`contextScrape`](packages/context-dev-ai-sdk/README.md#webpage-scraping) | Extract webpage content as Markdown, HTML, or JSON | Markdown and HTML |
| [`contextMap`](packages/context-dev-ai-sdk/README.md#website-mapping) | Discover URLs within a website | No |
| [`contextCrawl`](packages/context-dev-ai-sdk/README.md#website-crawling) | Read multiple pages across a website | No |
| [`contextParse`](packages/context-dev-ai-sdk/README.md#file-parsing) | Convert files into Markdown | No |

All tools are ready to use with Vercel AI SDK's tool-calling capabilities.

## Documentation

See the [package documentation](packages/context-dev-ai-sdk/README.md) for usage examples, supported options, authentication, configuration, and combining multiple tools in an agent.

## Resources

- [Context.dev Documentation](https://docs.context.dev)
- [Context.dev TypeScript SDK](https://docs.context.dev/sdks/typescript)
- [Vercel AI SDK Documentation](https://ai-sdk.dev/docs)

## Contributing

Contributions are welcome!

For local development, use Node.js 22.18+ within the 22.x series or Node.js 24.11+, and pnpm 11.15.0.

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm typecheck
pnpm test
pnpm build
pnpm run pack
```

Verify the packed package:

```bash
npm run test:package -- <tarball>
```

Please follow the [commit convention](git-convention.md) and include a changeset for any changes affecting the published package.

For bugs, feature requests, and feedback, [open an issue](https://github.com/evensurface/context-dev-ai-sdk/issues).

## License

[MIT](LICENSE)
