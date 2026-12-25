import { type Tool, tool } from "ai"
import ContextDev, { type ClientOptions } from "context.dev"
import { z } from "zod"

import { snapshotDefaultHeaders } from "../default-headers.js"

const mapInputSchema = z.object({
  domain: z
    .string()
    .trim()
    .pipe(z.hostname().min(3))
    .describe(
      "The website domain to map, such as docs.example.com. Use a bare domain without a URL.",
    ),
})

const maxLinksSchema = z.number().int().min(1).max(100_000)

type MapParams = ContextDev.WebMapURLsParams
type MapResponse = ContextDev.WebMapURLsResponse

export type ContextMapOptions = {
  clientOptions?: Omit<ClientOptions, "defaultQuery">
  mapOptions?: Pick<
    MapParams,
    | "excludeUrlRegex"
    | "includeSubdomains"
    | "maxAgeMs"
    | "maxLinks"
    | "policies"
    | "search"
    | "sitemapUrl"
    | "tags"
    | "timeoutOpts"
    | "urlRegex"
    | "zdr"
  >
}

type ContextMapInput = z.infer<typeof mapInputSchema>

type ContextMapOutput = Pick<MapResponse, "domain" | "partial"> & {
  urls: Pick<MapResponse["urls"][number], "url" | "title" | "description">[]
}

export function contextMap({
  clientOptions,
  mapOptions,
}: ContextMapOptions = {}): Tool<ContextMapInput, ContextMapOutput> {
  if (clientOptions && "defaultQuery" in clientOptions) {
    throw new TypeError(
      "Pass mapping parameters through mapOptions instead of clientOptions.defaultQuery",
    )
  }

  const maxLinks = maxLinksSchema.parse(
    mapOptions?.maxLinks === undefined ? 20 : mapOptions.maxLinks,
  )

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
    description: "Discover URLs on a website and return available page titles and descriptions.",
    inputSchema: mapInputSchema,
    execute: async ({ domain }, { abortSignal }) => {
      const timeoutOpts = mapOptions?.timeoutOpts
      const response = await client.web.mapUrls(
        {
          domain,
          excludeUrlRegex: mapOptions?.excludeUrlRegex,
          includeSubdomains: mapOptions?.includeSubdomains,
          maxAgeMs: mapOptions?.maxAgeMs,
          maxLinks,
          policies: mapOptions?.policies,
          search: mapOptions?.search,
          sitemapUrl: mapOptions?.sitemapUrl,
          tags: mapOptions?.tags,
          timeoutOpts: timeoutOpts && {
            milliseconds: timeoutOpts.milliseconds,
            behavior: timeoutOpts.behavior,
          },
          urlRegex: mapOptions?.urlRegex,
          zdr: mapOptions?.zdr,
        },
        { signal: abortSignal },
      )

      return {
        domain: response.domain,
        urls: response.urls.map(({ url, title, description }) => ({
          url,
          ...(title !== undefined && { title }),
          ...(description !== undefined && { description }),
        })),
        ...(response.partial !== undefined && { partial: response.partial }),
      }
    },
  })
}
