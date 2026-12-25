import { asSchema } from "ai"
import type ContextDev from "context.dev"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { type ContextScrapeOptions, contextScrape } from "../src/index.js"

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  scrape: vi.fn(),
}))

vi.mock("context.dev", () => ({
  default: class {
    constructor(options: unknown) {
      mocks.createClient(options)
    }

    web = { scrape: mocks.scrape }
  },
}))

const requestedUrl = "https://example.com"
const scrapeResponse: Pick<
  ContextDev.WebScrapeResponse,
  "url" | "metadata" | "markdown" | "html" | "json"
> = {
  url: "https://example.com/final",
  metadata: { title: "Example" },
  markdown: { data: "# Example", requested: true, success: true },
  html: { data: "<h1>Example</h1>", requested: true, success: true },
  json: {
    data: { page: { title: "Example", sections: ["Intro", "Details"] } },
    requested: true,
    success: true,
  },
}
const jsonParams: ContextDev.WebScrapeParams.JsonParams = {
  schema: {
    type: "object",
    properties: {
      page: {
        type: "object",
        properties: {
          title: { type: "string" },
          sections: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
  instructions: "Use the visible headings.",
}

async function executeScrape(options: ContextScrapeOptions = {}, abortSignal?: AbortSignal) {
  const scrape = contextScrape(options)
  if (!scrape.execute) {
    throw new Error("Scrape tool is not executable")
  }

  return scrape.execute(
    { url: requestedUrl },
    { toolCallId: "test-call", messages: [], context: {}, abortSignal },
  )
}

describe("contextScrape", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.scrape.mockResolvedValue(scrapeResponse)
  })

  it("leaves client defaults to Context.dev", () => {
    contextScrape()

    expect(mocks.createClient).toHaveBeenCalledWith(undefined)
  })

  describe("input validation", () => {
    async function validate(input: unknown) {
      const schema = asSchema(contextScrape().inputSchema)
      if (!schema.validate) {
        throw new Error("Scrape input schema is not validatable")
      }

      return schema.validate(input)
    }

    it.each(["http://example.com", "https://example.com/path?query=value"])(
      "accepts %s",
      async (url) => {
        expect(await validate({ url })).toMatchObject({ success: true, value: { url } })
      },
    )

    it.each([
      "",
      "example.com",
      "https://",
      "ftp://example.com",
      "file:///example.txt",
      "javascript:void(0)",
      undefined,
    ])("rejects %s", async (url) => {
      expect(await validate({ url })).toMatchObject({ success: false })
    })
  })

  it("requests only Markdown and enables main-content filtering by default", async () => {
    await executeScrape()

    expect(mocks.scrape).toHaveBeenCalledExactlyOnceWith(
      { url: requestedUrl, formats: { markdown: true }, sharedParams: { mainContentOnly: true } },
      { signal: undefined },
    )
  })

  it("requests and returns HTML only when Markdown is disabled", async () => {
    const formats = { markdown: false, html: true }

    expect(await executeScrape({ scrapeOptions: { formats } })).toStrictEqual({
      url: scrapeResponse.url,
      title: "Example",
      html: { success: true, data: "<h1>Example</h1>", truncated: false },
    })
    expect(mocks.scrape).toHaveBeenCalledExactlyOnceWith(
      { url: requestedUrl, formats, sharedParams: { mainContentOnly: true } },
      { signal: undefined },
    )
  })

  it("forwards the native extraction options and preserves structured JSON above the text limit", async () => {
    const formats = { json: true }

    expect(
      await executeScrape({ scrapeOptions: { formats, jsonParams }, maxCharacters: 1 }),
    ).toStrictEqual({
      url: scrapeResponse.url,
      title: "Example",
      json: { success: true, data: scrapeResponse.json.data },
    })
    expect(mocks.scrape).toHaveBeenCalledExactlyOnceWith(
      { url: requestedUrl, formats, jsonParams, sharedParams: { mainContentOnly: true } },
      { signal: undefined },
    )
  })

  it("returns multiple formats from a single request and preserves the native JSON truncation flag", async () => {
    mocks.scrape.mockResolvedValue({
      ...scrapeResponse,
      json: { ...scrapeResponse.json, isTruncated: true },
    })
    const formats = { markdown: true, html: true, json: true }

    expect(await executeScrape({ scrapeOptions: { formats, jsonParams } })).toStrictEqual({
      url: scrapeResponse.url,
      title: "Example",
      markdown: { success: true, data: "# Example", truncated: false },
      html: { success: true, data: "<h1>Example</h1>", truncated: false },
      json: { success: true, data: scrapeResponse.json.data, isTruncated: true },
    })
    expect(mocks.scrape).toHaveBeenCalledExactlyOnceWith(
      {
        url: requestedUrl,
        formats,
        jsonParams,
        sharedParams: { mainContentOnly: true },
        allowPartialFormats: true,
      },
      { signal: undefined },
    )
  })

  it.each([{}, { markdown: false, html: false, json: false }])(
    "rejects a selection without enabled formats (%j)",
    (formats) => {
      expect(() => contextScrape({ scrapeOptions: { formats } })).toThrow(/Enable at least one/)
      expect(mocks.createClient).not.toHaveBeenCalled()
    },
  )

  it.each([
    [{ markdown: true, screenshot: true }, /screenshot/],
    [{ markdown: true, screenshot: false }, /screenshot/],
    [{ html: "true" }, /boolean/],
    [null, /object/],
  ])("rejects unsupported format selections (%j)", (formats, error) => {
    expect(() =>
      // @ts-expect-error Exercise invalid options from an untyped caller.
      contextScrape({ scrapeOptions: { formats } }),
    ).toThrow(error)
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it("requires a schema when JSON is enabled", () => {
    expect(() => contextScrape({ scrapeOptions: { formats: { json: true } } })).toThrow(
      /jsonParams\.schema/,
    )
    expect(() =>
      contextScrape({
        scrapeOptions: {
          formats: { json: true },
          // @ts-expect-error The native type requires a schema when jsonParams is supplied.
          jsonParams: { instructions: "Use the visible headings." },
        },
      }),
    ).toThrow(/jsonParams\.schema/)
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it("forwards native options and allows main-content filtering to be disabled", async () => {
    const clientOptions = {
      apiKey: "test-api-key",
      timeout: 60_000,
      maxRetries: 0,
      fetchOptions: { keepalive: true },
    }
    const scrapeOptions = {
      markdownParams: { includeLinks: false, sourcePreference: ["markdown-direct"] },
      sharedParams: {
        mainContentOnly: false,
        includeSelectors: ["article"],
        excludeSelectors: ["nav"],
      },
      maxAgeMs: 0,
      policies: ["policy-id"],
      tags: ["research"],
      timeoutOpts: { milliseconds: 30_000, behavior: "fail" },
      zdr: "enabled",
    } satisfies NonNullable<ContextScrapeOptions["scrapeOptions"]>
    const { signal } = new AbortController()

    await executeScrape({ clientOptions, scrapeOptions }, signal)

    expect(mocks.createClient).toHaveBeenCalledExactlyOnceWith(clientOptions)
    expect(mocks.scrape).toHaveBeenCalledExactlyOnceWith(
      { ...scrapeOptions, url: requestedUrl, formats: { markdown: true } },
      { signal },
    )
  })

  it.each([
    ["actions", { actions: [{ type: "scroll", direction: "down" }] }],
    ["profile", { profile: { type: "existing", profileId: "example-profile" } }],
    ["headers", { headers: { "X-Custom-Header": "example-value" } }],
    ["customProxy", { customProxy: { host: "example.com", port: 8080 } }],
    ["viewport", { viewport: { width: 1280, height: 800 } }],
  ])("rejects the unsupported sharedParams property %s", (key, extraParams) => {
    const sharedParams = { mainContentOnly: false, ...extraParams }

    expect(() => contextScrape({ scrapeOptions: { sharedParams } })).toThrow(
      `Unsupported scrapeOptions.sharedParams property: ${key}`,
    )
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it("prevents later mutations from adding an unsupported shared parameter", async () => {
    const sharedParams = { mainContentOnly: false, includeSelectors: ["article"] }
    const scrape = contextScrape({ scrapeOptions: { sharedParams } })
    if (!scrape.execute) {
      throw new Error("Scrape tool is not executable")
    }

    Reflect.set(sharedParams, "headers", { "X-Custom-Header": "example-value" })
    await scrape.execute(
      { url: requestedUrl },
      { toolCallId: "test-call", messages: [], context: {} },
    )

    expect(mocks.scrape).toHaveBeenCalledExactlyOnceWith(
      {
        url: requestedUrl,
        formats: { markdown: true },
        sharedParams: { mainContentOnly: false, includeSelectors: ["article"] },
      },
      { signal: undefined },
    )
  })

  it("returns the final URL, title, and Markdown", async () => {
    expect(await executeScrape()).toStrictEqual({
      url: scrapeResponse.url,
      title: "Example",
      markdown: { success: true, data: "# Example", truncated: false },
    })
  })

  it("omits an unavailable title and preserves empty Markdown", async () => {
    mocks.scrape.mockResolvedValue({
      ...scrapeResponse,
      metadata: {},
      markdown: { ...scrapeResponse.markdown, data: "" },
    })

    expect(await executeScrape()).toStrictEqual({
      url: scrapeResponse.url,
      markdown: { success: true, data: "", truncated: false },
    })
  })

  it("truncates Markdown at 20,000 characters by default", async () => {
    const markdown = "a".repeat(20_000)
    mocks.scrape.mockResolvedValue({
      ...scrapeResponse,
      markdown: { ...scrapeResponse.markdown, data: `${markdown}b` },
    })

    expect(await executeScrape()).toMatchObject({ markdown: { data: markdown, truncated: true } })
  })

  it("truncates Markdown and HTML independently and preserves content at the exact limit", async () => {
    const scrapeOptions = { formats: { markdown: true, html: true } }

    expect(await executeScrape({ scrapeOptions, maxCharacters: 9 })).toMatchObject({
      markdown: { data: "# Example", truncated: false },
      html: { data: "<h1>Examp", truncated: true },
    })
    mocks.scrape.mockResolvedValue({
      ...scrapeResponse,
      html: { ...scrapeResponse.html, data: "" },
    })
    expect(await executeScrape({ scrapeOptions, maxCharacters: 4 })).toMatchObject({
      markdown: { data: "# Ex", truncated: true },
      html: { data: "", truncated: false },
    })
  })

  it.each([
    { data: "😀😁", maxCharacters: 1, expected: "😀", truncated: true },
    { data: "a😀éz", maxCharacters: 3, expected: "a😀é", truncated: true },
    { data: "😀é", maxCharacters: 2, expected: "😀é", truncated: false },
  ])(
    "counts Unicode code points in Markdown and HTML ($data, limit $maxCharacters)",
    async ({ data, maxCharacters, expected, truncated }) => {
      mocks.scrape.mockResolvedValue({
        ...scrapeResponse,
        markdown: { ...scrapeResponse.markdown, data },
        html: { ...scrapeResponse.html, data },
      })

      expect(
        await executeScrape({
          scrapeOptions: { formats: { markdown: true, html: true } },
          maxCharacters,
        }),
      ).toMatchObject({
        markdown: { data: expected, truncated },
        html: { data: expected, truncated },
      })
    },
  )

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects an invalid character limit of %s",
    (maxCharacters) => {
      expect(() => contextScrape({ maxCharacters })).toThrow()
      expect(mocks.createClient).not.toHaveBeenCalled()
    },
  )

  it("reports Markdown-level failures with the Context.dev error code", async () => {
    mocks.scrape.mockResolvedValue({
      ...scrapeResponse,
      markdown: { ...scrapeResponse.markdown, success: false, error_code: "WEBSITE_BLOCKED" },
    })

    await expect(executeScrape()).rejects.toThrow(
      "Context.dev scrape failed: markdown: WEBSITE_BLOCKED",
    )
  })

  it("returns successful formats alongside per-format errors", async () => {
    mocks.scrape.mockResolvedValue({
      ...scrapeResponse,
      markdown: { requested: true, success: false, data: null, error_code: "OUTPUT_TOO_LARGE" },
      json: {
        requested: true,
        success: false,
        data: null,
        error_code: "KEYLESS_OPTION_REQUIRES_KEY",
      },
    })

    const formats = { markdown: true, html: true, json: true }
    expect(await executeScrape({ scrapeOptions: { formats, jsonParams } })).toStrictEqual({
      url: scrapeResponse.url,
      title: "Example",
      markdown: { success: false, error_code: "OUTPUT_TOO_LARGE" },
      html: { success: true, data: "<h1>Example</h1>", truncated: false },
      json: { success: false, error_code: "KEYLESS_OPTION_REQUIRES_KEY" },
    })
  })

  it("reports each failed format when no requested output succeeds", async () => {
    mocks.scrape.mockResolvedValue({
      ...scrapeResponse,
      html: { requested: true, success: false, data: null, error_code: "WEBSITE_BLOCKED" },
      json: { requested: true, success: true, data: null },
    })

    const formats = { html: true, json: true }
    await expect(executeScrape({ scrapeOptions: { formats, jsonParams } })).rejects.toThrow(
      "Context.dev scrape failed: html: WEBSITE_BLOCKED, json: JSON_UNAVAILABLE",
    )
  })

  it.each([
    { requested: true, success: true, data: null },
    { requested: true, success: true },
    undefined,
  ])("rejects unavailable Markdown data (%j)", async (markdown) => {
    mocks.scrape.mockResolvedValue({ ...scrapeResponse, markdown })

    await expect(executeScrape()).rejects.toThrow(
      "Context.dev scrape failed: markdown: MARKDOWN_UNAVAILABLE",
    )
  })

  it("propagates Context.dev SDK errors unchanged", async () => {
    const error = new Error("Rate limit exceeded")
    mocks.scrape.mockRejectedValue(error)

    await expect(executeScrape()).rejects.toBe(error)
  })
})
