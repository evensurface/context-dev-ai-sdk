import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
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
const consumer = mkdtempSync(join(tmpdir(), "context-dev-ai-sdk-smoke-"))

try {
  const options = { cwd: consumer, stdio: "inherit" }
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({
      private: true,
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
      resolve(tarball),
    ],
    { ...options, env: installEnv },
  )

  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { strictEqual } from "node:assert"
       import { contextCrawl, contextMap, contextParse, contextScrape } from ${packageSpecifier}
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
       const { contextCrawl, contextMap, contextParse, contextScrape } = require(${packageSpecifier})
       strictEqual(typeof contextCrawl({ clientOptions: { apiKey: "test-api-key" } }).execute, "function")
       strictEqual(typeof contextScrape({ clientOptions: { apiKey: null } }).execute, "function")
       strictEqual(typeof contextMap({ clientOptions: { apiKey: "test-api-key" } }).execute, "function")
       strictEqual(typeof contextParse({ file: new File(["fixture"], "fixture.txt"), clientOptions: { apiKey: "test-api-key" } }).execute, "function")`,
    ],
    options,
  )

  writeFileSync(
    join(consumer, "import.mts"),
    `import { contextCrawl, type ContextCrawlOptions, contextMap, type ContextMapOptions, contextParse, type ContextParseOptions, contextScrape, type ContextScrapeOptions } from ${packageSpecifier}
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
      "--noEmit",
      "import.mts",
      "require.cts",
    ],
    options,
  )
  console.log("Package smoke test passed for ESM, CommonJS, and TypeScript declarations.")
} finally {
  rmSync(consumer, { recursive: true, force: true })
}
