import { APIUserAbortError, BadRequestError } from "context.dev"
import { expect, it, vi } from "vitest"

import { type ContextParseOptions, contextParse } from "../src/index.js"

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
  if (!parse.execute) throw new Error("Parse tool is not executable")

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
  if (!parse.execute) throw new Error("Parse tool is not executable")

  await expect(parse.execute({}, executionOptions)).rejects.toBeInstanceOf(BadRequestError)
  expect(new URL(String(fetch.mock.calls[0]?.[0])).searchParams.has("extension")).toBe(false)
})

it("forwards cancellation and snapshots fetch options", async () => {
  const controller = new AbortController()
  const fetchOptions = { keepalive: true }
  const fetch = vi.fn<typeof globalThis.fetch>(async (_url, request) => {
    expect(request?.keepalive).toBe(true)
    controller.abort()
    request?.signal?.throwIfAborted()
    return Response.json(response)
  })
  const parse = contextParse({
    file,
    clientOptions: { apiKey: "test-api-key", fetchOptions, fetch },
  })
  if (!parse.execute) throw new Error("Parse tool is not executable")

  Reflect.set(fetchOptions, "signal", new AbortController().signal)
  fetchOptions.keepalive = false
  await expect(
    parse.execute({}, { ...executionOptions, abortSignal: controller.signal }),
  ).rejects.toBeInstanceOf(APIUserAbortError)
  expect(fetch).toHaveBeenCalledTimes(1)
})

it.each([
  {
    format: "Headers",
    prepareHeaders: () => {
      const defaultHeaders = new Headers({ "x-label": "original" })
      return { defaultHeaders, mutate: () => defaultHeaders.set("x-label", "changed") }
    },
    label: "original",
    authorization: "Bearer test-api-key",
  },
  {
    format: "tuples",
    prepareHeaders: () => {
      const label = ["x-label", "original"]
      const defaultHeaders = [label, ["authorization", null]]
      return {
        defaultHeaders,
        mutate: () => {
          label[1] = "changed"
          defaultHeaders.pop()
        },
      }
    },
    label: "original",
    authorization: null,
  },
  {
    format: "record",
    prepareHeaders: () => {
      const labels = ["original", "second"]
      const defaultHeaders = { "x-label": labels, authorization: null }
      return {
        defaultHeaders,
        mutate: () => {
          labels[0] = "changed"
          Reflect.deleteProperty(defaultHeaders, "authorization")
        },
      }
    },
    label: "original, second",
    authorization: null,
  },
])(
  "snapshots $format default headers while preserving removal",
  async ({ prepareHeaders, label, authorization }) => {
    const { defaultHeaders, mutate } = prepareHeaders()
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(response))
    const parse = contextParse({
      file,
      clientOptions: { apiKey: "test-api-key", defaultHeaders, fetch },
    })
    if (!parse.execute) throw new Error("Parse tool is not executable")

    mutate()
    await parse.execute({}, executionOptions)
    expect(fetch).toHaveBeenCalledTimes(1)
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers)
    expect(headers.get("x-label")).toBe(label)
    expect(headers.get("authorization")).toBe(authorization)
  },
)

it("rejects default query parameters from the client", () => {
  const clientOptions = { apiKey: "test-api-key", defaultQuery: { forceOcr: "true" } }
  expect(() => contextParse({ file, clientOptions })).toThrow(/clientOptions\.defaultQuery/)
})

it.each(["?forceOcr=true", "#fragment"])("rejects a base URL ending in %s", (suffix) => {
  const clientOptions = { apiKey: "test-api-key", baseURL: `https://api.example.com/v1${suffix}` }
  expect(() => contextParse({ file, clientOptions })).toThrow(/base URL/)
})

it.each([
  ["body", "replacement"],
  ["headers", { "content-type": "application/json" }],
  ["method", "GET"],
  ["signal", new AbortController().signal],
])("rejects fetchOptions.%s overrides", (key, value) => {
  const fetchOptions = { keepalive: true, [key]: value }
  const clientOptions = { fetchOptions } satisfies ContextParseOptions["clientOptions"]
  expect(() => contextParse({ file, clientOptions })).toThrow(
    `Unsupported clientOptions.fetchOptions.${key}`,
  )
})
