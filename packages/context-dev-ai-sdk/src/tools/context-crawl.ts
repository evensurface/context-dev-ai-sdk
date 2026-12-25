import { type Tool, tool } from "ai"
import ContextDev, { type ClientOptions } from "context.dev"
import { z } from "zod"

import { snapshotDefaultHeaders } from "../default-headers.js"

const crawlInputSchema = z.object({
  url: z.url({ protocol: /^https?$/ }).describe("The public HTTP or HTTPS URL to start crawling."),
})

type CrawlParams = ContextDev.WebWebCrawlMdParams
type CrawlResponse = ContextDev.WebWebCrawlMdResponse

export type ContextCrawlOptions = {
  clientOptions?: Omit<ClientOptions, "defaultQuery">
  crawlOptions?: Pick<
    CrawlParams,
    | "country"
    | "excludeSelectors"
    | "excludeUrlRegex"
    | "followSubdomains"
    | "includeFrames"
    | "includeImages"
    | "includeLinks"
    | "includeSelectors"
    | "maxAgeMs"
    | "maxDepth"
    | "maxPages"
    | "pdf"
    | "policies"
    | "settleAnimations"
    | "shortenBase64Images"
    | "sourcePreference"
    | "stopAfterMs"
    | "tags"
    | "timeoutOpts"
    | "urlRegex"
    | "useMainContentOnly"
    | "waitForMs"
    | "zdr"
  >
  maxCharacters?: number
}

type ContextCrawlInput = z.infer<typeof crawlInputSchema>
type CrawlPage = CrawlResponse["results"][number]
type ContextCrawlOutput = Pick<CrawlResponse, "metadata" | "partial"> & {
  results: (Pick<CrawlPage, "markdown"> & {
    metadata: Pick<
      CrawlPage["metadata"],
      | "url"
      | "sourceUrl"
      | "finalUrl"
      | "title"
      | "crawlDepth"
      | "statusCode"
      | "success"
      | "error_code"
    >
    truncated: boolean
  })[]
}

export function contextCrawl({
  clientOptions,
  crawlOptions,
  maxCharacters = 20_000,
}: ContextCrawlOptions = {}): Tool<ContextCrawlInput, ContextCrawlOutput> {
  const characterLimit = z.number().int().positive().parse(maxCharacters)
  const maxPages = z
    .number()
    .int()
    .min(1)
    .max(500)
    .parse(crawlOptions?.maxPages === undefined ? 5 : crawlOptions.maxPages)

  if (clientOptions && "defaultQuery" in clientOptions) {
    throw new TypeError(
      "Pass crawl parameters through crawlOptions instead of clientOptions.defaultQuery",
    )
  }

  // The SDK spreads fetchOptions after the generated request. Keep those fields reserved.
  const fetchOptions = clientOptions?.fetchOptions && { ...clientOptions.fetchOptions }
  for (const key of ["body", "headers", "method", "signal"]) {
    if (fetchOptions && key in fetchOptions) {
      throw new TypeError(`Unsupported clientOptions.fetchOptions.${key}`)
    }
  }
  const defaultHeaders = snapshotDefaultHeaders(clientOptions?.defaultHeaders)
  const client = new ContextDev(
    defaultHeaders || fetchOptions
      ? { ...clientOptions, defaultHeaders, fetchOptions }
      : clientOptions,
  )
  // The SDK appends the endpoint path to baseURL and includes any resulting query parameters.
  if (/[?#]/.test(client.baseURL)) {
    throw new TypeError("The Context.dev base URL must be free of query parameters and fragments")
  }

  return tool({
    description: "Crawl related public webpages from a starting URL and return their Markdown.",
    inputSchema: crawlInputSchema,
    execute: async ({ url }, { abortSignal }) => {
      const pdf = crawlOptions?.pdf
      const timeoutOpts = crawlOptions?.timeoutOpts
      const response = await client.web.webCrawlMd(
        {
          url,
          country: crawlOptions?.country,
          excludeSelectors: crawlOptions?.excludeSelectors,
          excludeUrlRegex: crawlOptions?.excludeUrlRegex,
          followSubdomains: crawlOptions?.followSubdomains,
          includeFrames: crawlOptions?.includeFrames,
          includeImages: crawlOptions?.includeImages,
          includeLinks: crawlOptions?.includeLinks,
          includeSelectors: crawlOptions?.includeSelectors,
          maxAgeMs: crawlOptions?.maxAgeMs,
          maxDepth: crawlOptions?.maxDepth,
          maxPages,
          pdf: pdf && {
            end: pdf.end,
            ocr: pdf.ocr,
            shouldParse: pdf.shouldParse,
            start: pdf.start,
          },
          policies: crawlOptions?.policies,
          settleAnimations: crawlOptions?.settleAnimations,
          shortenBase64Images: crawlOptions?.shortenBase64Images,
          sourcePreference: crawlOptions?.sourcePreference,
          stopAfterMs: crawlOptions?.stopAfterMs,
          tags: crawlOptions?.tags,
          timeoutOpts: timeoutOpts && {
            milliseconds: timeoutOpts.milliseconds,
            behavior: timeoutOpts.behavior,
          },
          urlRegex: crawlOptions?.urlRegex,
          useMainContentOnly: crawlOptions?.useMainContentOnly ?? true,
          waitForMs: crawlOptions?.waitForMs,
          zdr: crawlOptions?.zdr,
        },
        { signal: abortSignal },
      )

      let remainingCharacters = characterLimit
      return {
        metadata: response.metadata,
        ...(response.partial !== undefined && { partial: response.partial }),
        results: response.results.map(({ markdown, metadata }) => {
          let end = 0
          for (const character of markdown) {
            if (remainingCharacters === 0) break
            remainingCharacters--
            end += character.length
          }

          const { url, sourceUrl, finalUrl, title, crawlDepth, statusCode, success, error_code } =
            metadata
          return {
            markdown: markdown.slice(0, end),
            truncated: end < markdown.length,
            metadata: {
              url,
              sourceUrl,
              finalUrl,
              title,
              crawlDepth,
              statusCode,
              success,
              ...(error_code !== undefined && { error_code }),
            },
          }
        }),
      }
    },
  })
}
