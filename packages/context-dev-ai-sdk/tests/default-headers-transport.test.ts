import type { ClientOptions } from "context.dev"
import { expect, it, vi } from "vitest"

import { contextCrawl, contextMap, contextScrape, contextSearch } from "../src/index.js"

const url = "https://example.com"
const executionOptions = { toolCallId: "test-call", messages: [], context: {} }

it.each([
  {
    name: "search",
    prepare(clientOptions: ClientOptions) {
      const search = contextSearch({ clientOptions })
      return () => search.execute?.({ query: "TypeScript" }, executionOptions)
    },
    response: { results: [] },
  },
  {
    name: "scrape",
    prepare(clientOptions: ClientOptions) {
      const scrape = contextScrape({ clientOptions })
      return () => scrape.execute?.({ url }, executionOptions)
    },
    response: { url, markdown: { data: "# Example", requested: true, success: true } },
  },
  {
    name: "map",
    prepare(clientOptions: ClientOptions) {
      const map = contextMap({ clientOptions })
      return () => map.execute?.({ domain: "example.com" }, executionOptions)
    },
    response: { domain: "example.com", urls: [] },
  },
  {
    name: "crawl",
    prepare(clientOptions: ClientOptions) {
      const crawl = contextCrawl({ clientOptions })
      return () => crawl.execute?.({ url }, executionOptions)
    },
    response: {
      results: [],
      metadata: { maxCrawlDepth: 0, numFailed: 0, numSkipped: 0, numSucceeded: 0, numUrls: 0 },
    },
  },
])(
  "$name sends the original default headers after caller mutation",
  async ({ prepare, response }) => {
    const labels = ["original", "second"]
    const defaultHeaders = { "x-label": labels, "user-agent": null }
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(response))
    const execute = prepare({ apiKey: "test-api-key", defaultHeaders, fetch })

    labels[0] = "changed"
    Reflect.deleteProperty(defaultHeaders, "user-agent")
    await execute()

    expect(fetch).toHaveBeenCalledTimes(1)
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers)
    expect(headers.get("x-label")).toBe("original, second")
    expect(headers.has("user-agent")).toBe(false)
  },
)
