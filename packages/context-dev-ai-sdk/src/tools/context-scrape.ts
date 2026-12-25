import { type Tool, tool } from "ai"
import ContextDev, { type ClientOptions } from "context.dev"
import { z } from "zod"

import { snapshotDefaultHeaders } from "../default-headers.js"

const scrapeInputSchema = z.object({
  url: z.url({ protocol: /^https?$/ }).describe("The public HTTP or HTTPS webpage URL to read."),
})

type ScrapeParams = ContextDev.WebScrapeParams
type ScrapeFormats = Pick<ContextDev.WebScrapeParams.Formats, "markdown" | "html" | "json">
type ScrapeResponse = ContextDev.WebScrapeResponse

const sharedParamKeys = [
  "dismissCookies",
  "dismissPopups",
  "excludeSelectors",
  "includeFrames",
  "includeSelectors",
  "mainContentOnly",
  "parsers",
  "waitFor",
] as const

const scrapeFormatsSchema = z
  .strictObject({
    markdown: z.boolean().optional(),
    html: z.boolean().optional(),
    json: z.boolean().optional(),
  })
  .refine(({ markdown, html, json }) => markdown || html || json, {
    message: "Enable at least one scrape format: markdown, html, or json",
  })

export type ContextScrapeOptions = {
  clientOptions?: ClientOptions
  scrapeOptions?: Pick<
    ScrapeParams,
    "jsonParams" | "markdownParams" | "maxAgeMs" | "policies" | "tags" | "timeoutOpts" | "zdr"
  > & {
    formats?: ScrapeFormats
    sharedParams?: Pick<NonNullable<ScrapeParams["sharedParams"]>, (typeof sharedParamKeys)[number]>
  }
  maxCharacters?: number
}

type ContextScrapeInput = z.infer<typeof scrapeInputSchema>

type ScrapeFailure = { success: false; error_code: string }
type ScrapeTextResult = { success: true; data: string; truncated: boolean } | ScrapeFailure
type ScrapeJsonResult =
  | ({ success: true; data: NonNullable<ScrapeResponse["json"]["data"]> } & Pick<
      ScrapeResponse["json"],
      "isTruncated"
    >)
  | ScrapeFailure

type ContextScrapeOutput = {
  url: string
  title?: string
  markdown?: ScrapeTextResult
  html?: ScrapeTextResult
  json?: ScrapeJsonResult
}

function scrapeTextResult(
  format: "markdown" | "html",
  result: ScrapeResponse["markdown" | "html"] | undefined,
  characterLimit: number,
): ScrapeTextResult {
  if (!result?.success || typeof result.data !== "string") {
    return {
      success: false,
      error_code: result?.error_code ?? `${format.toUpperCase()}_UNAVAILABLE`,
    }
  }

  if (result.data.length <= characterLimit) {
    return { success: true, data: result.data, truncated: false }
  }

  let end = 0
  let characters = 0
  for (const character of result.data) {
    if (characters === characterLimit) break
    end += character.length
    characters++
  }

  return { success: true, data: result.data.slice(0, end), truncated: end < result.data.length }
}

function scrapeJsonResult(result: ScrapeResponse["json"] | undefined): ScrapeJsonResult {
  if (!result?.success || result.data == null) {
    return { success: false, error_code: result?.error_code ?? "JSON_UNAVAILABLE" }
  }

  return {
    success: true,
    data: result.data,
    ...(result.isTruncated !== undefined ? { isTruncated: result.isTruncated } : {}),
  }
}

export function contextScrape({
  clientOptions,
  scrapeOptions,
  maxCharacters = 20_000,
}: ContextScrapeOptions = {}): Tool<ContextScrapeInput, ContextScrapeOutput> {
  const characterLimit = z.number().int().positive().parse(maxCharacters)
  const formats = scrapeFormatsSchema.parse(
    scrapeOptions?.formats === undefined ? { markdown: true } : scrapeOptions.formats,
  )
  const sharedParams = { ...scrapeOptions?.sharedParams }
  for (const key of Reflect.ownKeys(sharedParams)) {
    if (!sharedParamKeys.some((supportedKey) => supportedKey === key)) {
      throw new TypeError(`Unsupported scrapeOptions.sharedParams property: ${String(key)}`)
    }
  }
  sharedParams.mainContentOnly ??= true

  const jsonParams = structuredClone(scrapeOptions?.jsonParams)
  const jsonSchema = jsonParams?.schema
  if (
    formats.json &&
    (!jsonSchema || typeof jsonSchema !== "object" || Array.isArray(jsonSchema))
  ) {
    throw new TypeError(
      "scrapeOptions.jsonParams.schema is required when JSON extraction is enabled",
    )
  }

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
    description: "Read a public webpage and return its content in the configured formats.",

    inputSchema: scrapeInputSchema,

    execute: async ({ url }, { abortSignal }) => {
      const response = await client.web.scrape(
        {
          url,
          formats,
          // Keep text outputs if a keyless request cannot extract JSON.
          ...(formats.json && (formats.markdown || formats.html) && { allowPartialFormats: true }),
          jsonParams,
          markdownParams: scrapeOptions?.markdownParams,
          maxAgeMs: scrapeOptions?.maxAgeMs,
          policies: scrapeOptions?.policies,
          sharedParams,
          tags: scrapeOptions?.tags,
          timeoutOpts: scrapeOptions?.timeoutOpts,
          zdr: scrapeOptions?.zdr,
        },
        { signal: abortSignal },
      )

      const outputs = {
        ...(formats.markdown && {
          markdown: scrapeTextResult("markdown", response.markdown, characterLimit),
        }),
        ...(formats.html && { html: scrapeTextResult("html", response.html, characterLimit) }),
        ...(formats.json && { json: scrapeJsonResult(response.json) }),
      }
      const results = Object.entries(outputs)
      const failures = results.flatMap(([format, result]) =>
        result.success ? [] : [`${format}: ${result.error_code}`],
      )
      if (failures.length === results.length) {
        throw new Error(`Context.dev scrape failed: ${failures.join(", ")}`)
      }

      const title = response.metadata?.title
      return {
        url: response.url,
        ...(title !== undefined ? { title } : {}),
        ...outputs,
      }
    },
  })
}
