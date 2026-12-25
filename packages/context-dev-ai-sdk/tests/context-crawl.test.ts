import { asSchema } from "ai"
import type ContextDev from "context.dev"
import { beforeEach, expect, it, vi } from "vitest"

import { type ContextCrawlOptions, contextCrawl } from "../src/index.js"

const mocks = vi.hoisted(() => ({ webCrawlMd: vi.fn() }))

vi.mock("context.dev", () => ({
  default: class {
    baseURL = "https://api.context.dev/v1"
    web = { webCrawlMd: mocks.webCrawlMd }
  },
}))

const url = "https://example.com/docs"
const secondUrl = "https://example.com/docs/guide"
const firstPage = {
  markdown: "# Documentation",
  metadata: {
    url,
    sourceUrl: url,
    finalUrl: url,
    title: "Documentation",
    crawlDepth: 0,
    statusCode: 200,
    success: true,
  },
}
const secondPage = {
  markdown: "# Guide",
  metadata: {
    url: secondUrl,
    sourceUrl: secondUrl,
    finalUrl: "https://example.com/docs/guides",
    title: "Guide",
    crawlDepth: 1,
    statusCode: 200,
    success: true,
  },
}
const crawlResponse: ContextDev.WebWebCrawlMdResponse = {
  results: [firstPage, secondPage],
  metadata: { maxCrawlDepth: 1, numFailed: 0, numSkipped: 0, numSucceeded: 2, numUrls: 2 },
  cache_metadata: { status: "miss", age_ms: 0 },
  request_id: "test-request-id",
}

async function executeCrawl(options?: ContextCrawlOptions) {
  const crawl = contextCrawl(options)
  if (!crawl.execute) throw new Error("Crawl tool is not executable")

  return crawl.execute({ url }, { toolCallId: "test-call", messages: [], context: {} })
}

async function validate(input: unknown) {
  const schema = asSchema(contextCrawl().inputSchema)
  if (!schema.validate) throw new Error("Crawl input schema is not validatable")

  return schema.validate(input)
}

beforeEach(() => {
  mocks.webCrawlMd.mockReset().mockResolvedValue(crawlResponse)
})

it.each([url, "http://example.com/docs"])(
  "accepts %s and strips model-supplied crawl options",
  async (url) => {
    expect(await validate({ url, maxPages: 500, followSubdomains: true })).toEqual({
      success: true,
      value: { url },
    })
  },
)

it.each(["", "example.com", "/docs", "ftp://example.com", "file:///tmp/docs", undefined])(
  "rejects invalid start URL %s",
  async (url) => {
    expect(await validate({ url })).toMatchObject({ success: false })
  },
)

it("defaults to five pages and main-content filtering", async () => {
  await executeCrawl()

  expect(mocks.webCrawlMd).toHaveBeenCalledExactlyOnceWith(
    { url, maxPages: 5, useMainContentOnly: true },
    { signal: undefined },
  )
})

it.each([0, -1, 1.5, 501, Number.NaN, Number.POSITIVE_INFINITY])(
  "rejects maxPages outside the supported integer range: %s",
  (maxPages) => {
    expect(() => contextCrawl({ crawlOptions: { maxPages } })).toThrow()
  },
)

it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
  "rejects an invalid character budget: %s",
  (maxCharacters) => {
    expect(() => contextCrawl({ maxCharacters })).toThrow()
  },
)

it("returns Markdown, source URLs, and compact page metadata in response order", async () => {
  mocks.webCrawlMd.mockResolvedValue({
    ...crawlResponse,
    partial: false,
    results: [
      { ...firstPage, metadata: { ...firstPage.metadata, jsonLd: [{ data: "raw page data" }] } },
      secondPage,
    ],
  })

  expect(await executeCrawl()).toStrictEqual({
    results: [
      { ...firstPage, truncated: false },
      { ...secondPage, truncated: false },
    ],
    metadata: crawlResponse.metadata,
    partial: false,
  })
})

it("shares the character budget across pages without splitting Unicode code points", async () => {
  mocks.webCrawlMd.mockResolvedValue({
    ...crawlResponse,
    results: [
      { ...firstPage, markdown: "ab" },
      { ...secondPage, markdown: "😀c" },
      { ...secondPage, markdown: "more" },
    ],
  })

  expect(await executeCrawl({ maxCharacters: 3 })).toMatchObject({
    results: [
      { markdown: "ab", truncated: false },
      { markdown: "😀", truncated: true },
      { markdown: "", truncated: true, metadata: { url: secondUrl } },
    ],
  })
})

it("defaults to 20,000 Markdown characters total", async () => {
  const markdown = "a".repeat(10_000)
  mocks.webCrawlMd.mockResolvedValue({
    ...crawlResponse,
    results: [
      { ...firstPage, markdown },
      { ...secondPage, markdown: `${markdown}b` },
    ],
  })

  expect(await executeCrawl()).toMatchObject({
    results: [
      { markdown, truncated: false },
      { markdown, truncated: true },
    ],
  })
})

it.each([true, false])(
  "returns page failures alongside native results (partial=%s)",
  async (partial) => {
    const failedPage = {
      markdown: "",
      metadata: {
        ...secondPage.metadata,
        success: false,
        statusCode: 404,
        error_code: "NOT_FOUND",
      },
    }
    const results = partial ? [firstPage, failedPage] : [failedPage]
    const metadata = {
      ...crawlResponse.metadata,
      numUrls: results.length,
      numSucceeded: results.length - 1,
      numFailed: 1,
    }
    mocks.webCrawlMd.mockResolvedValue({ ...crawlResponse, partial, metadata, results })

    expect(await executeCrawl()).toStrictEqual({
      partial,
      metadata,
      results: results.map((page) => ({ ...page, truncated: false })),
    })
  },
)

it("propagates SDK request failures unchanged", async () => {
  const error = new Error("Start URL not found")
  mocks.webCrawlMd.mockRejectedValue(error)

  await expect(executeCrawl()).rejects.toBe(error)
})
