import { asSchema } from "ai"
import type ContextDev from "context.dev"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { type ContextSearchOptions, contextSearch } from "../src/index.js"

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  search: vi.fn(),
}))

vi.mock("context.dev", () => ({
  default: class {
    constructor(options: unknown) {
      mocks.createClient(options)
    }

    search = mocks.search
  },
}))

const searchResponse: ContextDev.SearchResponse = {
  request_id: "test-request-id",
  next_cursor: null,
  results: [
    {
      title: "TypeScript",
      url: "https://www.typescriptlang.org",
      description: "TypeScript is JavaScript with syntax for types.",
      published_at: null,
      entities: [],
    },
  ],
}

async function executeSearch(
  options: ContextSearchOptions = {},
  query = "TypeScript",
  abortSignal?: AbortSignal,
) {
  const searchTool = contextSearch(options)

  if (!searchTool.execute) {
    throw new Error("Search tool is not executable")
  }

  const executionOptions = {
    toolCallId: "test-call",
    messages: [],
    context: {},
    abortSignal,
  }

  return searchTool.execute({ query }, executionOptions)
}

describe("contextSearch", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.search.mockResolvedValue(searchResponse)
  })

  it("leaves client defaults to Context.dev", () => {
    contextSearch()

    expect(mocks.createClient).toHaveBeenCalledWith(undefined)
  })
  describe("input validation", () => {
    async function validate(input: unknown) {
      const schema = asSchema(contextSearch().inputSchema)

      if (!schema.validate) {
        throw new Error("Search input schema is not validatable")
      }

      return schema.validate(input)
    }

    it("accepts a valid query", async () => {
      expect(await validate({ query: "TypeScript" })).toMatchObject({
        success: true,
        value: { query: "TypeScript" },
      })
    })

    it("trims surrounding whitespace", async () => {
      expect(await validate({ query: "  TypeScript  " })).toMatchObject({
        success: true,
        value: { query: "TypeScript" },
      })
    })

    it.each(["", "   ", "a".repeat(501), 123, null, undefined])(
      "rejects invalid query: %s",
      async (query) => {
        expect(await validate({ query })).toMatchObject({
          success: false,
        })
      },
    )

    it("accepts a query containing exactly 500 characters", async () => {
      expect(await validate({ query: "a".repeat(500) })).toMatchObject({
        success: true,
      })
    })
  })

  describe("search execution", () => {
    it("uses the web index and default result limit", async () => {
      await executeSearch()

      expect(mocks.search).toHaveBeenCalledExactlyOnceWith(
        { query: "TypeScript", limit: 5, index: { id: "web" } },
        { signal: undefined },
      )
    })

    it("keeps native client options separate from the search request", async () => {
      const clientOptions = {
        apiKey: "test-api-key",
        timeout: 60_000,
        maxRetries: 0,
        fetchOptions: { keepalive: true },
      }
      const searchOptions = {
        limit: 10,
        tags: ["research"],
        index: {
          includeDomains: ["github.com"],
          languages: ["en"],
          date: { from: "2026-01-01" },
          highlights: { maxCharacters: 1000 },
        },
      } satisfies ContextSearchOptions["searchOptions"]
      const controller = new AbortController()

      await executeSearch({ clientOptions, searchOptions }, "TypeScript", controller.signal)

      expect(mocks.createClient).toHaveBeenCalledWith(clientOptions)
      expect(mocks.search).toHaveBeenCalledExactlyOnceWith(
        { ...searchOptions, query: "TypeScript", index: { ...searchOptions.index, id: "web" } },
        { signal: controller.signal },
      )
    })
  })
  describe("search output", () => {
    it("returns only relevant result fields", async () => {
      const result = await executeSearch()

      expect(result).toStrictEqual({
        results: [
          {
            title: "TypeScript",
            url: "https://www.typescriptlang.org",
            description: "TypeScript is JavaScript with syntax for types.",
            published_at: null,
          },
        ],
      })
    })

    it("preserves highlights when available", async () => {
      mocks.search.mockResolvedValue({
        ...searchResponse,
        results: [
          {
            ...searchResponse.results[0],
            highlights: ["JavaScript with syntax for types."],
          },
        ],
      })

      expect(await executeSearch()).toEqual({
        results: [
          {
            title: "TypeScript",
            url: "https://www.typescriptlang.org",
            description: "TypeScript is JavaScript with syntax for types.",
            published_at: null,
            highlights: ["JavaScript with syntax for types."],
          },
        ],
      })
    })

    it("returns an empty array when no results are found", async () => {
      mocks.search.mockResolvedValue({
        ...searchResponse,
        results: [],
      })

      expect(await executeSearch()).toEqual({
        results: [],
      })
    })

    it("propagates SDK errors", async () => {
      const error = new Error("Rate limit exceeded")

      mocks.search.mockRejectedValue(error)

      await expect(executeSearch()).rejects.toBe(error)
    })
  })
})
