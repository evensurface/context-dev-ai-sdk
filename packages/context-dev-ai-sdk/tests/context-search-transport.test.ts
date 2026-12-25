import { expect, it, vi } from "vitest"

import { type ContextSearchOptions, contextSearch } from "../src/index.js"

const input = { query: "TypeScript" }
const executionOptions = { toolCallId: "test-call", messages: [], context: {} }

it("sends only the configured web search fields and keeps credentials out of the body", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ results: [] }))
  const searchOptions = {
    limit: 2,
    zdr: "enabled" as const,
    apiKey: "test-api-key",
    cursor: "other-page",
    query: "other query",
    unrelated: true,
    index: {
      id: "news",
      includeDomains: ["example.com"],
      countries: ["de"],
      highlights: { maxCharacters: 200, extra: true },
    },
  }
  const search = contextSearch({
    clientOptions: { apiKey: searchOptions.apiKey, fetch },
    searchOptions,
  })
  if (!search.execute) throw new Error("Search tool is not executable")
  searchOptions.index.includeDomains.pop()
  Reflect.set(searchOptions, "zdr", "disabled")
  await search.execute(input, executionOptions)

  const [url, request] = fetch.mock.calls[0] ?? []
  expect(new URL(String(url)).pathname).toBe("/v1/search")
  expect(new Headers(request?.headers).get("authorization")).toBe("Bearer test-api-key")
  expect(JSON.parse(String(request?.body))).toStrictEqual({
    query: input.query,
    limit: 2,
    zdr: "enabled",
    index: { id: "web", includeDomains: ["example.com"], highlights: { maxCharacters: 200 } },
  })
})

it("captures search settings, web filters and client query defaults at creation", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ results: [] }))
  const defaultQuery = { label: "original" }
  const searchOptions = {
    limit: 3,
    index: {
      excludeDomains: ["example.com"],
      languages: ["en"],
      date: { from: "2026-01-01", to: "2026-01-31" },
      highlights: { maxCharacters: 500 },
    },
    policies: ["policy"],
    tags: ["test"],
    swarm: { id: "research" },
    timeoutOpts: { milliseconds: 5000, behavior: "fail" },
  } satisfies ContextSearchOptions["searchOptions"]
  const original = structuredClone(searchOptions)
  const search = contextSearch({
    clientOptions: { apiKey: "test", fetch, defaultQuery },
    searchOptions,
  })
  if (!search.execute) throw new Error("Search tool is not executable")

  defaultQuery.label = "changed"
  searchOptions.limit = 100
  searchOptions.index.excludeDomains.pop()
  searchOptions.index.languages.pop()
  searchOptions.index.date.from = "2025-01-01"
  searchOptions.index.highlights.maxCharacters = 1000
  searchOptions.policies.pop()
  searchOptions.tags.push("extra")
  searchOptions.swarm.id = "changed"
  searchOptions.timeoutOpts.milliseconds = 10000
  await search.execute(input, executionOptions)

  const [url, request] = fetch.mock.calls[0] ?? []
  expect(new URL(String(url)).searchParams.get("label")).toBe("original")
  expect(JSON.parse(String(request?.body))).toStrictEqual({
    ...original,
    ...input,
    index: { ...original.index, id: "web" },
  })
})

it("sends a basic search without credentials when apiKey is null", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ results: [] }))
  const search = contextSearch({ clientOptions: { apiKey: null, fetch } })
  if (!search.execute) throw new Error("Search tool is not executable")
  await search.execute(input, executionOptions)

  const request = fetch.mock.calls[0]?.[1]
  expect(new Headers(request?.headers).has("authorization")).toBe(false)
  expect(JSON.parse(String(request?.body))).toStrictEqual({
    query: input.query,
    limit: 5,
    index: { id: "web" },
  })
})
