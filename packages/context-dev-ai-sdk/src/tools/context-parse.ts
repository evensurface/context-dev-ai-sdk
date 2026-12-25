import { type Tool, tool } from "ai"
import ContextDev, { type ClientOptions } from "context.dev"
import { z } from "zod"

import { snapshotDefaultHeaders } from "../default-headers.js"

const parseInputSchema = z.strictObject({})
const maxFileBytes = 50 * 1024 * 1024

type ParseParams = ContextDev.ParseHandleParams
type ParseResponse = ContextDev.ParseHandleResponse

export type ContextParseOptions = {
  file: File
  clientOptions?: Omit<ClientOptions, "defaultQuery">
  parseOptions?: Pick<
    ParseParams,
    | "describeFigures"
    | "extension"
    | "forceOcr"
    | "includeImages"
    | "includeLinks"
    | "includeNumberedPages"
    | "ocr"
    | "pdf"
    | "shortenBase64Images"
    | "tags"
    | "useMainContentOnly"
    | "zdr"
  >
  maxCharacters?: number
}

type ContextParseInput = z.infer<typeof parseInputSchema>
type ContextParseOutput = Pick<ParseResponse, "markdown" | "type"> & { truncated: boolean }

export function contextParse(
  options: ContextParseOptions,
): Tool<ContextParseInput, ContextParseOutput> {
  if (!(options?.file instanceof File)) {
    throw new TypeError("contextParse requires an application-provided File")
  }
  const { file, clientOptions, parseOptions, maxCharacters = 20_000 } = options
  if (file.size === 0) {
    throw new RangeError("The file must not be empty")
  }
  if (file.size > maxFileBytes) {
    throw new RangeError("The file must be at most 50 MiB")
  }
  const characterLimit = z.number().int().positive().parse(maxCharacters)

  if (clientOptions && "defaultQuery" in clientOptions) {
    throw new TypeError(
      "Pass parsing parameters through parseOptions instead of clientOptions.defaultQuery",
    )
  }

  // The SDK spreads fetch options after constructing the binary request.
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
  if (/[?#]/.test(client.baseURL)) {
    throw new TypeError("The Context.dev base URL must be free of query parameters and fragments")
  }

  const pdf = parseOptions?.pdf
  const tags = parseOptions?.tags
  const params: ParseParams = {
    describeFigures: parseOptions?.describeFigures,
    extension: parseOptions?.extension,
    forceOcr: parseOptions?.forceOcr,
    includeImages: parseOptions?.includeImages,
    includeLinks: parseOptions?.includeLinks,
    includeNumberedPages: parseOptions?.includeNumberedPages,
    ocr: parseOptions?.ocr,
    pdf: pdf && { start: pdf.start, end: pdf.end },
    shortenBase64Images: parseOptions?.shortenBase64Images,
    tags: tags && [...tags],
    useMainContentOnly: parseOptions?.useMainContentOnly,
    zdr: parseOptions?.zdr,
  }

  return tool({
    description: "Convert the application-provided file to Markdown.",
    inputSchema: parseInputSchema,
    execute: async (_input, { abortSignal }) => {
      const { markdown, type } = await client.parse.handle(file, params, { signal: abortSignal })

      let end = 0
      let characters = 0
      for (const character of markdown) {
        if (characters === characterLimit) break
        end += character.length
        characters++
      }
      return { markdown: markdown.slice(0, end), type, truncated: end < markdown.length }
    },
  })
}
