import { expect, it, vi } from "vitest"

import { type ContextScrapeOptions, contextScrape } from "../src/index.js"

function createScrapeRequest(scrapeOptions: ContextScrapeOptions["scrapeOptions"]) {
  const url = "https://example.com"
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({
      url,
      markdown: { data: "# Example", requested: true, success: true },
    }),
  )
  const scrape = contextScrape({ clientOptions: { apiKey: null, fetch }, scrapeOptions })

  return async () => {
    if (!scrape.execute) {
      throw new Error("Scrape tool is not executable")
    }

    await scrape.execute({ url }, { toolCallId: "test-call", messages: [], context: {} })
    expect(fetch).toHaveBeenCalledTimes(1)
    return JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))
  }
}

it("sends only supported scrape options through the native SDK", async () => {
  const scrapeOptions = { maxAgeMs: 0, swarm: { id: "research", once: true } }
  const request = createScrapeRequest(scrapeOptions)

  expect(await request()).toStrictEqual({
    url: "https://example.com",
    formats: { markdown: true },
    maxAgeMs: 0,
    sharedParams: { mainContentOnly: true },
  })
})

it.each([
  { sharedParams: {}, expected: true },
  { sharedParams: { mainContentOnly: undefined }, expected: true },
  { sharedParams: { mainContentOnly: false }, expected: false },
])("sends mainContentOnly=$expected for $sharedParams", async ({ sharedParams, expected }) => {
  const request = createScrapeRequest({ sharedParams })

  expect(await request()).toMatchObject({ sharedParams: { mainContentOnly: expected } })
})

it("captures nested scrape settings and the selected formats at creation", async () => {
  const scrapeOptions = {
    formats: { markdown: true },
    sharedParams: {
      includeSelectors: ["article"],
      parsers: { pdf: { endPage: 3 } },
    },
    markdownParams: { sourcePreference: ["markdown-direct"] },
    policies: ["policy"],
    tags: ["test"],
    timeoutOpts: { milliseconds: 5000 },
    zdr: "enabled",
  } satisfies ContextScrapeOptions["scrapeOptions"]
  const original = structuredClone(scrapeOptions)
  const request = createScrapeRequest(scrapeOptions)

  Reflect.set(scrapeOptions.formats, "html", true)
  scrapeOptions.sharedParams.includeSelectors.push("footer")
  scrapeOptions.sharedParams.parsers.pdf.endPage = 10
  scrapeOptions.markdownParams.sourcePreference.pop()
  scrapeOptions.policies.pop()
  scrapeOptions.tags.pop()
  scrapeOptions.timeoutOpts.milliseconds = 1000
  Reflect.set(scrapeOptions, "zdr", "disabled")
  expect(await request()).toStrictEqual({
    ...original,
    url: "https://example.com",
    sharedParams: { ...original.sharedParams, mainContentOnly: true },
  })
})

it("snapshots JSON extraction options and their nested schema before sending the request", async () => {
  const schema = { type: "object", properties: { heading: { type: "string" } } }
  const jsonParams = { schema, instructions: "Read the heading." }
  const scrapeOptions = { formats: { markdown: true, json: true }, jsonParams }
  const request = createScrapeRequest(scrapeOptions)

  schema.type = "array"
  schema.properties.heading.type = "number"
  jsonParams.instructions = "Read the footer."
  Reflect.deleteProperty(scrapeOptions, "jsonParams")

  expect(await request()).toMatchObject({
    formats: { markdown: true, json: true },
    allowPartialFormats: true,
    jsonParams: {
      schema: { type: "object", properties: { heading: { type: "string" } } },
      instructions: "Read the heading.",
    },
  })
})
