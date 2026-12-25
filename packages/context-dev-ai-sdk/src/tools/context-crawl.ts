import { type Tool, tool } from "ai"
import type { ClientOptions, ContextDev } from "context.dev"
import { z } from "zod"

import { createClient } from "../utils/create-client.js"
import { maxCharactersSchema, truncateText } from "../utils/text-limit.js"

const crawlInputSchema = z.object({
  url: z.url({ protocol: /^https?$/ }).describe("The public HTTP or HTTPS URL to start crawling."),
})

const maxPagesSchema = z.int().min(1).max(500).default(5)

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
export type ContextCrawlOutput = Pick<CrawlResponse, "metadata" | "partial"> & {
  results: {
    markdown: CrawlPage["markdown"]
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
  }[]
}

export function contextCrawl({
  clientOptions,
  crawlOptions,
  maxCharacters,
}: ContextCrawlOptions = {}): Tool<ContextCrawlInput, ContextCrawlOutput> {
  const characterLimit = maxCharactersSchema.parse(maxCharacters)
  const maxPages = maxPagesSchema.parse(crawlOptions?.maxPages)

  if (clientOptions && "defaultQuery" in clientOptions) {
    throw new TypeError(
      "Pass crawl parameters through crawlOptions instead of clientOptions.defaultQuery",
    )
  }

  const client = createClient(clientOptions)

  const pdf = crawlOptions?.pdf
  const timeoutOpts = crawlOptions?.timeoutOpts
  const params = structuredClone({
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
  } satisfies Omit<CrawlParams, "url">)

  return tool({
    description: "Crawl related public webpages from a starting URL and return their Markdown.",
    inputSchema: crawlInputSchema,
    execute: async ({ url }, { abortSignal }) => {
      const response = await client.web.webCrawlMd({ url, ...params }, { signal: abortSignal })

      let remainingCharacters = characterLimit
      return {
        metadata: response.metadata,
        ...(response.partial !== undefined && { partial: response.partial }),
        results: response.results.map(({ markdown, metadata }) => {
          const page = truncateText(markdown, remainingCharacters)
          remainingCharacters = page.remaining

          const { url, sourceUrl, finalUrl, title, crawlDepth, statusCode, success, error_code } =
            metadata
          return {
            markdown: page.text,
            truncated: page.truncated,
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
