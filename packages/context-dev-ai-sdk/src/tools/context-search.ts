import { type Tool, tool } from "ai"
import type { ContextDev } from "context.dev"
import { z } from "zod"

import { type ContextClientOptions, createClient } from "../utils/create-client.js"

const searchInputSchema = z.object({
  query: z.string().trim().min(1).max(500).describe("The query to search for on the web."),
})

export type ContextSearchOptions = {
  clientOptions?: ContextClientOptions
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
  const client = createClient(clientOptions)

  const index = searchOptions?.index
  const date = index?.date
  const highlights = index?.highlights
  const timeoutOpts = searchOptions?.timeoutOpts
  const params = structuredClone({
    index: {
      id: "web",
      date: date && { from: date.from, to: date.to },
      excludeDomains: index?.excludeDomains,
      highlights: highlights && { maxCharacters: highlights.maxCharacters },
      includeDomains: index?.includeDomains,
      languages: index?.languages,
    },
    limit: searchOptions?.limit ?? 5,
    policies: searchOptions?.policies,
    swarm: searchOptions?.swarm && { id: searchOptions.swarm.id },
    tags: searchOptions?.tags,
    timeoutOpts: timeoutOpts && {
      milliseconds: timeoutOpts.milliseconds,
      behavior: timeoutOpts.behavior,
    },
    zdr: searchOptions?.zdr,
  } satisfies Omit<ContextDev.SearchParams, "query">)

  return tool({
    description: "Search the web for current information and relevant sources.",
    inputSchema: searchInputSchema,

    execute: async ({ query }, { abortSignal }) => {
      const response = await client.search({ query, ...params }, { signal: abortSignal })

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
