import { asSchema } from "ai"
import type ContextDev from "context.dev"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { type ContextMapOptions, contextMap } from "../src/index.js"

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  mapUrls: vi.fn(),
}))

vi.mock("context.dev", () => ({
  default: class {
    constructor(options: unknown) {
      mocks.createClient(options)
    }

    web = { mapUrls: mocks.mapUrls }
  },
}))

const mapResponse: ContextDev.WebMapURLsResponse = {
  domain: "example.com",
  success: true,
  request_id: "test-request-id",
  cache_metadata: { status: "hit", age_ms: 500 },
  key_metadata: { credits_consumed: 1, credits_remaining: 99 },
  urls: [
    {
      url: "https://example.com/docs",
      title: "Documentation",
      description: "Product guides and reference.",
      keywords: ["docs"],
      language: "en",
    },
    { url: "https://example.com/help" },
  ],
}

async function executeMap(options: ContextMapOptions = {}, abortSignal?: AbortSignal) {
  const map = contextMap(options)
  if (!map.execute) {
    throw new Error("Map tool is not executable")
  }

  return map.execute(
    { domain: "Example.com" },
    { toolCallId: "test-call", messages: [], context: {}, abortSignal },
  )
}

describe("contextMap", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.mapUrls.mockResolvedValue(mapResponse)
  })

  describe("input validation", () => {
    async function validate(input: unknown) {
      const schema = asSchema(contextMap().inputSchema)
      if (!schema.validate) {
        throw new Error("Map input schema is not validatable")
      }

      return schema.validate(input)
    }

    it("accepts a bare subdomain and discards developer options from model input", async () => {
      expect(await validate({ domain: " docs.example.com ", maxLinks: 500 })).toEqual({
        success: true,
        value: { domain: "docs.example.com" },
      })
    })

    it.each([
      "",
      "ab",
      "example..com",
      "example.com:8080",
      "https://example.com",
      "example.com/a",
      undefined,
    ])("rejects an invalid domain: %s", async (domain) => {
      expect(await validate({ domain })).toMatchObject({ success: false })
    })
  })

  it("defaults to 20 URLs and leaves other settings to Context.dev", async () => {
    await executeMap()

    expect(mocks.createClient).toHaveBeenCalledWith(undefined)
    expect(mocks.mapUrls).toHaveBeenCalledExactlyOnceWith(
      { domain: "Example.com", maxLinks: 20 },
      { signal: undefined },
    )
  })

  it("forwards supported map options and the AI SDK abort signal", async () => {
    const clientOptions = { apiKey: "test-api-key", timeout: 60_000, maxRetries: 0 }
    const mapOptions = {
      excludeUrlRegex: "/archive/",
      includeSubdomains: false,
      maxAgeMs: 0,
      maxLinks: 100_000,
      policies: ["policy-id"],
      search: "product documentation",
      sitemapUrl: "https://example.com/docs-sitemap.xml",
      tags: ["research"],
      timeoutOpts: { milliseconds: 5000 },
      urlRegex: "/docs/",
      zdr: "enabled",
    } satisfies ContextMapOptions["mapOptions"]
    const { signal } = new AbortController()

    await executeMap({ clientOptions, mapOptions }, signal)

    expect(mocks.createClient).toHaveBeenCalledWith(clientOptions)
    expect(mocks.mapUrls).toHaveBeenCalledExactlyOnceWith(
      { ...mapOptions, domain: "Example.com" },
      { signal },
    )
  })

  it.each([0, -1, 1.5, 100_001, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects a maxLinks value outside the supported integer range: %s",
    (maxLinks) => {
      expect(() => contextMap({ mapOptions: { maxLinks } })).toThrow()
    },
  )

  it("returns the normalized domain and relevant URL fields in response order", async () => {
    expect(await executeMap()).toStrictEqual({
      domain: "example.com",
      urls: [
        {
          url: "https://example.com/docs",
          title: "Documentation",
          description: "Product guides and reference.",
        },
        { url: "https://example.com/help" },
      ],
    })
  })

  it("preserves all returned URLs and the native partial flag", async () => {
    mocks.mapUrls.mockResolvedValue({ ...mapResponse, partial: true })

    expect(await executeMap({ mapOptions: { maxLinks: 3 } })).toEqual({
      domain: "example.com",
      partial: true,
      urls: [
        {
          url: "https://example.com/docs",
          title: "Documentation",
          description: "Product guides and reference.",
        },
        { url: "https://example.com/help" },
      ],
    })
  })

  it("preserves an empty map and an explicit false partial flag", async () => {
    mocks.mapUrls.mockResolvedValue({ ...mapResponse, urls: [], partial: false })

    expect(await executeMap()).toStrictEqual({ domain: "example.com", urls: [], partial: false })
  })

  it("propagates SDK errors unchanged", async () => {
    const error = new Error("Rate limit exceeded")
    mocks.mapUrls.mockRejectedValue(error)

    await expect(executeMap()).rejects.toBe(error)
  })
})
