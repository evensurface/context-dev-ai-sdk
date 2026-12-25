import { APIUserAbortError } from "context.dev"
import { expect, it, vi } from "vitest"

import { type ContextCrawlOptions, contextCrawl } from "../src/index.js"

const input = { url: "https://example.com/docs" }
const executionOptions = { toolCallId: "test-call", messages: [], context: {} }
const emptyResponse = {
  results: [],
  metadata: { maxCrawlDepth: 0, numFailed: 0, numSkipped: 0, numSucceeded: 0, numUrls: 0 },
  partial: true,
}

it("posts only supported crawl parameters through the native SDK", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(emptyResponse))
  const supportedOptions = {
    country: "de",
    excludeSelectors: [".banner"],
    excludeUrlRegex: "/archive/",
    followSubdomains: false,
    includeFrames: "auto",
    includeImages: false,
    includeLinks: false,
    includeSelectors: null,
    maxAgeMs: 0,
    maxDepth: 0,
    maxPages: 500,
    pdf: { end: 2, ocr: true, shouldParse: true, start: 1 },
    policies: ["policy-id"],
    settleAnimations: true,
    shortenBase64Images: true,
    sourcePreference: ["markdown-direct", "html-conversion"],
    stopAfterMs: 20_000,
    tags: ["docs"],
    timeoutOpts: { milliseconds: 15_000, behavior: "return-partial" },
    urlRegex: "/docs/",
    useMainContentOnly: false,
    waitForMs: 0,
    zdr: "enabled",
  } satisfies ContextCrawlOptions["crawlOptions"]
  const crawlOptions = {
    ...structuredClone(supportedOptions),
    url: "https://example.net",
    formats: { html: true },
    customProxy: { host: "proxy.example.com", port: 8080 },
    sharedParams: { headers: { Cookie: "test-cookie" } },
    pdf: { ...supportedOptions.pdf, extra: true },
    timeoutOpts: { ...supportedOptions.timeoutOpts, extra: true },
  }
  const crawl = contextCrawl({
    clientOptions: { apiKey: "test-api-key", baseURL: "https://api.example.com/v1", fetch },
    crawlOptions,
  })
  if (!crawl.execute) throw new Error("Crawl tool is not executable")

  Reflect.set(crawlOptions, "maxPages", 1000)
  Reflect.set(crawlOptions, "zdr", "disabled")
  crawlOptions.policies.pop()
  crawlOptions.tags.push("other")
  crawlOptions.excludeSelectors.pop()
  crawlOptions.sourcePreference.reverse()
  crawlOptions.pdf.end = 20
  crawlOptions.timeoutOpts.milliseconds = 1000
  await expect(crawl.execute(input, executionOptions)).resolves.toStrictEqual(emptyResponse)

  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, request] = fetch.mock.calls[0] ?? []
  expect(String(url)).toBe("https://api.example.com/v1/web/crawl")
  expect(request?.method).toBe("POST")
  expect(JSON.parse(String(request?.body))).toStrictEqual({ ...supportedOptions, ...input })
})

it("rejects native default query parameters", () => {
  const clientOptions = { apiKey: "test-api-key", defaultQuery: { maxPages: "100" } }
  expect(() => contextCrawl({ clientOptions })).toThrow(/clientOptions\.defaultQuery/)
})

it.each(["?maxPages=100", "#fragment"])("rejects an API base URL ending in %s", (suffix) => {
  const clientOptions = { apiKey: "test-api-key", baseURL: `https://api.example.com/v1${suffix}` }
  expect(() => contextCrawl({ clientOptions })).toThrow(/base URL/)
})

it.each([
  ["body", JSON.stringify({ ...input, maxPages: 500 })],
  ["headers", { "Content-Type": "application/x-www-form-urlencoded" }],
  ["method", "GET"],
  ["signal", new AbortController().signal],
])("rejects fetchOptions.%s overrides", (key, value) => {
  const fetchOptions = { keepalive: true, [key]: value }
  expect(() => contextCrawl({ clientOptions: { fetchOptions } })).toThrow(
    `Unsupported clientOptions.fetchOptions.${key}`,
  )
})

it("forwards cancellation and snapshots fetch options before execution", async () => {
  const controller = new AbortController()
  const fetchOptions = { keepalive: true }
  const fetch = vi.fn<typeof globalThis.fetch>(async (_url, request) => {
    expect(request?.keepalive).toBe(true)
    controller.abort()
    request?.signal?.throwIfAborted()
    return Response.json(emptyResponse)
  })
  const crawl = contextCrawl({ clientOptions: { apiKey: "test-api-key", fetch, fetchOptions } })
  if (!crawl.execute) throw new Error("Crawl tool is not executable")

  Reflect.set(fetchOptions, "signal", new AbortController().signal)
  Reflect.set(fetchOptions, "keepalive", false)
  await expect(
    crawl.execute(input, { ...executionOptions, abortSignal: controller.signal }),
  ).rejects.toBeInstanceOf(APIUserAbortError)
  expect(fetch).toHaveBeenCalledTimes(1)
})
