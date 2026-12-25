import { afterEach, describe, expect, it, vi } from "vitest"

import {
  contextCrawl,
  contextMap,
  contextParse,
  contextScrape,
  contextSearch,
} from "../src/index.js"
import { createClient } from "../src/utils/create-client.js"

const file = new File(["test"], "test.txt")

afterEach(() => {
  vi.unstubAllEnvs()
})

describe.each([
  { name: "search", create: contextSearch },
  { name: "scrape", create: contextScrape },
  { name: "map", create: contextMap },
  { name: "crawl", create: contextCrawl },
  { name: "parse", create: contextParse },
])("$name client", ({ create }) => {
  it.each(["?key=value", "#fragment"])("checks the resolved base URL for %s", (suffix) => {
    const baseURL = `https://api.example.com/v1${suffix}`
    expect(() => create({ file, clientOptions: { baseURL } })).toThrow(/base URL/)

    vi.stubEnv("CONTEXT_DEV_BASE_URL", baseURL)
    expect(() => create({ file })).toThrow(/base URL/)
    expect(() =>
      create({ file, clientOptions: { baseURL: "https://api.example.com/v1" } }),
    ).not.toThrow()
  })
})

it("leaves authentication, base URL, timeout and retry defaults to Context.dev", () => {
  vi.stubEnv("CONTEXT_DEV_API_KEY", "env-test-key")
  vi.stubEnv("CONTEXT_DEV_BASE_URL", "https://api.example.com/v1")

  expect(createClient()).toMatchObject({
    apiKey: "env-test-key",
    baseURL: "https://api.example.com/v1",
    timeout: 120_000,
    maxRetries: 2,
  })
  expect(createClient({ apiKey: null, timeout: 1_500, maxRetries: 0 })).toMatchObject({
    apiKey: null,
    timeout: 1_500,
    maxRetries: 0,
  })
})
