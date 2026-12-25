import { type Tool, tool } from "ai"
import type { ClientOptions, ContextDev } from "context.dev"
import { z } from "zod"

import { createClient } from "../client.js"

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
export type ContextParseOutput = Pick<ParseResponse, "markdown" | "type"> & { truncated: boolean }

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

  const client = createClient(clientOptions)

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
