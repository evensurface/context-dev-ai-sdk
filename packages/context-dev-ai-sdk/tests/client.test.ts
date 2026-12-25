import { afterEach, describe, expect, it, vi } from "vitest"

import {
  contextCrawl,
  contextMap,
  contextParse,
  contextScrape,
  contextSearch,
} from "../src/index.js"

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
  it.each([
    ["body", "replacement"],
    ["headers", { "X-Test": "override" }],
    ["method", "PUT"],
    ["signal", new AbortController().signal],
  ] as const)("rejects fetchOptions.%s even when explicitly undefined", (key, value) => {
    for (const override of [value, undefined]) {
      const fetchOptions = { keepalive: true, [key]: override }
      expect(() => create({ file, clientOptions: { fetchOptions } })).toThrow(`fetchOptions.${key}`)
    }
  })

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
