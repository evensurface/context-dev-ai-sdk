import { type Tool, tool } from "ai"
import ContextDev, { type ClientOptions } from "context.dev"
import { z } from "zod"

import { snapshotDefaultHeaders } from "../default-headers.js"

const searchInputSchema = z.object({
  query: z.string().trim().min(1).max(500).describe("The query to search for on the web."),
})

export type ContextSearchOptions = {
  clientOptions?: ClientOptions
  searchOptions?: Omit<ContextDev.SearchParams, "query" | "index" | "cursor"> & {
    index?: Omit<ContextDev.SearchParams.SearchWebIndex, "id">
  }
}

type ContextSearchInput = z.infer<typeof searchInputSchema>

type ContextSearchResult = Pick<
  ContextDev.SearchResponse.Result,
  "title" | "url" | "description" | "published_at" | "highlights"
>

type ContextSearchOutput = {
  results: ContextSearchResult[]
}

export function contextSearch({
  clientOptions,
  searchOptions,
}: ContextSearchOptions = {}): Tool<ContextSearchInput, ContextSearchOutput> {
  // Snapshot fetch options because the SDK would let an untyped signal override request cancellation.
  const fetchOptions = clientOptions?.fetchOptions && { ...clientOptions.fetchOptions }
  if (fetchOptions && "signal" in fetchOptions) {
    throw new TypeError(
      "Pass cancellation through the AI SDK abortSignal instead of fetchOptions.signal",
    )
  }
  const defaultHeaders = snapshotDefaultHeaders(clientOptions?.defaultHeaders)
  const client = new ContextDev(
    defaultHeaders || fetchOptions
      ? { ...clientOptions, defaultHeaders, fetchOptions }
      : clientOptions,
  )

  return tool({
    description: "Search the web for current information and relevant sources.",
    inputSchema: searchInputSchema,

    execute: async ({ query }, { abortSignal }) => {
      const response = await client.search(
        {
          ...searchOptions,
          query,
          limit: searchOptions?.limit ?? 5,
          index: { ...searchOptions?.index, id: "web" },
        },
        { signal: abortSignal },
      )

      return {
        results: response.results.map(({ title, url, description, published_at, highlights }) => ({
          title,
          url,
          description,
          published_at,
          ...(highlights !== undefined ? { highlights } : {}),
        })),
      }
    },
  })
}
