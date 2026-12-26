import { execFileSync, execSync } from "node:child_process"
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const [tarball, ...extraArgs] = process.argv.slice(2)
// biome-ignore lint/suspicious/noUndeclaredEnvVars: npm provides its CLI path when running this script directly.
const npm = process.env.npm_execpath
if (!tarball || extraArgs.length || !npm) {
  throw new Error("Usage: npm run test:package -- <tarball>")
}

const packageJson = JSON.parse(
  readFileSync(new URL("../packages/context-dev-ai-sdk/package.json", import.meta.url), "utf8"),
)
const packageSpecifier = JSON.stringify(packageJson.name)
const tsc = fileURLToPath(
  new URL("../packages/context-dev-ai-sdk/node_modules/typescript/bin/tsc", import.meta.url),
)
const { packageManager } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
)

for (const manager of ["npm", "pnpm"]) {
  const consumer = mkdtempSync(join(tmpdir(), "context-dev-ai-sdk-smoke-"))
  try {
    testPackage(consumer, manager)
  } finally {
    rmSync(consumer, { recursive: true, force: true })
  }
}

function testPackage(consumer, manager) {
  const options = { cwd: consumer, stdio: "inherit" }
  copyFileSync(resolve(tarball), join(consumer, "sdk.tgz"))
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({
      private: true,
      ...(manager === "pnpm" && { packageManager }),
      dependencies: {
        [packageJson.name]: "file:./sdk.tgz",
        ai: packageJson.peerDependencies.ai,
      },
      devDependencies: {
        "@types/json-schema": "^7.0.15",
        "@types/node": "^22.0.0",
      },
    }),
  )
  // The consumer install has its own script policy and does not use the workspace's npm config.
  const installEnv = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.toLowerCase().startsWith("npm_config_")),
  )
  if (manager === "pnpm") {
    // Keep transitive SDK types out of the consumer's direct dependencies.
    writeFileSync(join(consumer, "pnpm-workspace.yaml"), "nodeLinker: isolated\n")
    execSync("pnpm install --ignore-scripts", { ...options, env: installEnv })
  } else {
    execFileSync(
      process.execPath,
      [
        npm,
        "install",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        "--no-package-lock",
        "--cache",
        join(consumer, ".npm-cache"),
      ],
      { ...options, env: installEnv },
    )
  }

  const readme = readFileSync(join(consumer, "node_modules", packageJson.name, "README.md"), "utf8")
  const searchSection = readme.split(/^## Web search\r?$/m)[1]?.split(/^## /m)[0]
  const searchExample = searchSection?.match(/```ts\s+([\s\S]*?)```/)?.[1]
  if (!searchExample) throw new Error("Missing introductory search example")

  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { deepStrictEqual, strictEqual } from "node:assert"
       import { contextCrawl, contextMap, contextParse, contextScrape } from ${packageSpecifier}
       delete process.env.CONTEXT_DEV_API_KEY
       delete process.env.CONTEXT_DEV_CUSTOM_HEADERS
       let request
       globalThis.fetch = async (_url, init) => {
         request = init
         return Response.json({ results: [] })
       }
       ${searchExample}
       await search.execute({ query: "TypeScript" }, { toolCallId: "example", messages: [], context: {} })
       strictEqual(new Headers(request.headers).has("authorization"), false)
       deepStrictEqual(JSON.parse(request.body), {
         query: "TypeScript", limit: 5, index: { id: "web", includeDomains: ["typescriptlang.org"] }
       })
       strictEqual(typeof contextCrawl({ clientOptions: { apiKey: "test-api-key" } }).execute, "function")
       strictEqual(typeof contextScrape({ clientOptions: { apiKey: null } }).execute, "function")
       strictEqual(typeof contextMap({ clientOptions: { apiKey: "test-api-key" } }).execute, "function")
       strictEqual(typeof contextParse({ file: new File(["fixture"], "fixture.txt"), clientOptions: { apiKey: "test-api-key" } }).execute, "function")`,
    ],
    options,
  )
  execFileSync(
    process.execPath,
    [
      "--input-type=commonjs",
      "-e",
      `const { strictEqual } = require("node:assert")
       const { extname } = require("node:path")
       const entry = require.resolve(${packageSpecifier})
       strictEqual(extname(entry), ".cjs", "Expected require() to resolve the CommonJS build")
       const { contextCrawl, contextMap, contextParse, contextScrape, contextSearch } = require(${packageSpecifier})
       strictEqual(typeof contextSearch({ clientOptions: { apiKey: null } }).execute, "function")
       strictEqual(typeof contextCrawl({ clientOptions: { apiKey: "test-api-key" } }).execute, "function")
       strictEqual(typeof contextScrape({ clientOptions: { apiKey: null } }).execute, "function")
       strictEqual(typeof contextMap({ clientOptions: { apiKey: "test-api-key" } }).execute, "function")
       strictEqual(typeof contextParse({ file: new File(["fixture"], "fixture.txt"), clientOptions: { apiKey: "test-api-key" } }).execute, "function")`,
    ],
    options,
  )

  writeFileSync(
    join(consumer, "import.mts"),
    `import { contextCrawl, type ContextCrawlOptions, contextMap, type ContextMapOptions, contextParse, type ContextParseOptions, contextScrape, type ContextScrapeOptions, contextSearch, type ContextSearchOptions } from ${packageSpecifier}
const searchOptions: ContextSearchOptions = { searchOptions: { index: { languages: ["en"] } } }
export const search = contextSearch(searchOptions)
const options: ContextScrapeOptions = { maxCharacters: 100 }
const mapOptions: ContextMapOptions = { mapOptions: { maxLinks: 5, urlRegex: "/docs/" } }
const crawlOptions: ContextCrawlOptions = { crawlOptions: { maxPages: 3, maxDepth: 1 } }
const parseOptions: ContextParseOptions = {
  file: new File(["fixture"], "fixture.txt"),
  parseOptions: { extension: "txt" },
}
export const crawl = contextCrawl(crawlOptions)
export const parse = contextParse(parseOptions)
export const scrape = contextScrape(options)
export const map = contextMap(mapOptions)\n`,
  )
  writeFileSync(
    join(consumer, "require.cts"),
    `import sdk = require(${packageSpecifier})
const searchOptions: sdk.ContextSearchOptions = { searchOptions: { limit: 3 } }
export const search = sdk.contextSearch(searchOptions)
const options: sdk.ContextScrapeOptions = {
  scrapeOptions: {
    formats: { html: true, json: true },
    jsonParams: { schema: { type: "object" } },
  },
}
const mapOptions: sdk.ContextMapOptions = { mapOptions: { includeSubdomains: true } }
const crawlOptions: sdk.ContextCrawlOptions = {
  crawlOptions: { pdf: { shouldParse: false }, timeoutOpts: { milliseconds: 20_000 } },
}
const parseOptions: sdk.ContextParseOptions = {
  file: new File(["fixture"], "fixture.pdf"),
  parseOptions: { extension: "pdf", pdf: { start: 1, end: 2 } },
}
export const crawl = sdk.contextCrawl(crawlOptions)
export const parse = sdk.contextParse(parseOptions)
export const scrape = sdk.contextScrape(options)
export const map = sdk.contextMap(mapOptions)\n`,
  )
  execFileSync(
    process.execPath,
    [
      tsc,
      "--module",
      "nodenext",
      "--strict",
      "--types",
      "node",
      "--declaration",
      "--emitDeclarationOnly",
      "import.mts",
      "require.cts",
    ],
    options,
  )
  console.log(`${manager} consumer passed ESM, CommonJS, and TypeScript declaration emission.`)
}
