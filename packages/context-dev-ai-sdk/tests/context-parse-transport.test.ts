import { APIUserAbortError, BadRequestError } from "context.dev"
import { assert, expect, it, vi } from "vitest"

import { contextParse } from "../src/index.js"

const bytes = Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0x00, 0xff)
const file = new File([bytes], "fixture.pdf", { type: "application/pdf" })
const executionOptions = { toolCallId: "test-call", messages: [], context: {} }
const response = { success: true, markdown: "# Parsed", type: "pdf", request_id: "test-request-id" }

it("sends raw file bytes and only the supported native query parameters", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(response))
  const parseOptions = {
    describeFigures: true,
    extension: "pdf" as const,
    forceOcr: true,
    includeImages: false,
    includeLinks: true,
    includeNumberedPages: true,
    ocr: true,
    pdf: { start: 1, end: 2, extra: true },
    shortenBase64Images: true,
    tags: ["docs", "test"],
    useMainContentOnly: false,
    zdr: "disabled" as const,
    client: "unsupported",
    file: "different.pdf",
    url: "https://example.com/report.pdf",
  }
  const parse = contextParse({
    file,
    clientOptions: { apiKey: "test-api-key", baseURL: "https://api.example.com/v1", fetch },
    parseOptions,
  })
  assert(parse.execute)

  parseOptions.pdf.end = 10
  parseOptions.tags.push("extra")
  parseOptions.ocr = false
  Reflect.set(parseOptions, "zdr", "enabled")
  await expect(parse.execute({}, executionOptions)).resolves.toStrictEqual({
    markdown: "# Parsed",
    type: "pdf",
    truncated: false,
  })

  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, request] = fetch.mock.calls[0] ?? []
  const endpoint = new URL(String(url))
  expect(`${endpoint.origin}${endpoint.pathname}`).toBe("https://api.example.com/v1/parse")
  expect(Object.fromEntries(endpoint.searchParams)).toStrictEqual({
    describeFigures: "true",
    extension: "pdf",
    forceOcr: "true",
    includeImages: "false",
    includeLinks: "true",
    includeNumberedPages: "true",
    ocr: "true",
    "pdf[start]": "1",
    "pdf[end]": "2",
    shortenBase64Images: "true",
    tags: "docs,test",
    useMainContentOnly: "false",
    zdr: "disabled",
  })
  const upload = new Request(endpoint, request)
  expect(upload.method).toBe("POST")
  expect(upload.headers.get("content-type")).toBe("application/octet-stream")
  expect(new Uint8Array(await upload.arrayBuffer())).toEqual(bytes)
})

it("propagates native SDK errors", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({ message: "Invalid document" }, { status: 400 }),
  )
  const parse = contextParse({ file, clientOptions: { apiKey: "test-api-key", fetch } })
  assert(parse.execute)

  await expect(parse.execute({}, executionOptions)).rejects.toBeInstanceOf(BadRequestError)
  expect(new URL(String(fetch.mock.calls[0]?.[0])).searchParams.has("extension")).toBe(false)
})

it("forwards cancellation to the native SDK transport", async () => {
  const controller = new AbortController()
  const fetch = vi.fn<typeof globalThis.fetch>(async (_url, request) => {
    controller.abort()
    request?.signal?.throwIfAborted()
    return Response.json(response)
  })
  const parse = contextParse({
    file,
    clientOptions: { apiKey: "test-api-key", fetch },
  })
  assert(parse.execute)

  await expect(
    parse.execute({}, { ...executionOptions, abortSignal: controller.signal }),
  ).rejects.toBeInstanceOf(APIUserAbortError)
  expect(fetch).toHaveBeenCalledTimes(1)
})
