import { asSchema } from "ai"
import type ContextDev from "context.dev"
import { beforeEach, expect, it, vi } from "vitest"

import { type ContextParseOptions, contextParse } from "../src/index.js"

const mocks = vi.hoisted(() => ({ handle: vi.fn() }))

vi.mock("context.dev", () => ({
  default: class {
    baseURL = "https://api.context.dev/v1"
    parse = { handle: mocks.handle }
  },
}))

const file = new File(["fixture"], "fixture.txt", { type: "text/plain" })
const executionOptions = { toolCallId: "test-call", messages: [], context: {} }
const response: ContextDev.ParseHandleResponse = {
  markdown: "# Parsed",
  type: "text",
  success: true,
  request_id: "test-request-id",
  key_metadata: { credits_consumed: 1, credits_remaining: 10 },
}

async function executeParse(options: ContextParseOptions) {
  const parse = contextParse(options)
  if (!parse.execute) throw new Error("Parse tool is not executable")
  return parse.execute({}, executionOptions)
}

beforeEach(() => {
  mocks.handle.mockReset().mockResolvedValue(response)
})

it("passes the application File directly and returns only the parse result", async () => {
  await expect(executeParse({ file })).resolves.toStrictEqual({
    markdown: "# Parsed",
    type: "text",
    truncated: false,
  })
  expect(mocks.handle).toHaveBeenCalledExactlyOnceWith(file, expect.any(Object), {
    signal: undefined,
  })
  expect(mocks.handle.mock.calls[0]?.[0]).toBe(file)
})

it("accepts only an empty object as model input", async () => {
  const schema = asSchema(contextParse({ file }).inputSchema)
  if (!schema.validate) throw new Error("Parse input schema is not validatable")

  expect(await schema.validate({})).toMatchObject({ success: true })
  for (const input of [
    { file: "ZGF0YQ==" },
    { bytes: [1, 2, 3] },
    { path: "report.pdf" },
    { url: "https://example.com/report.pdf" },
    { ocr: true },
  ]) {
    expect(await schema.validate(input)).toMatchObject({ success: false })
  }
  expect(mocks.handle).not.toHaveBeenCalled()
})

it.each([undefined, new Blob(["bytes"]), "report.pdf", new URL("https://example.com/report.pdf")])(
  "rejects an absent file or unsupported input (%s)",
  (invalidFile) => {
    // @ts-expect-error Runtime validation also protects JavaScript callers.
    expect(() => contextParse({ file: invalidFile })).toThrow(/application-provided File/)
    expect(mocks.handle).not.toHaveBeenCalled()
  },
)

it("rejects an empty file", () => {
  expect(() => contextParse({ file: new File([], "empty.txt") })).toThrow(/empty/)
  expect(mocks.handle).not.toHaveBeenCalled()
})

it("accepts 50 MiB and rejects a file one byte over the limit before calling the SDK", () => {
  const mib = new Blob([new Uint8Array(1024 * 1024)])
  const limit = new Blob(Array.from({ length: 50 }, () => mib))
  expect(() => contextParse({ file: new File([limit], "at-limit.txt") })).not.toThrow()
  expect(() => contextParse({ file: new File([limit, "x"], "oversized.txt") })).toThrow(/50 MiB/)
  expect(mocks.handle).not.toHaveBeenCalled()
})

it.each([
  { limit: 2, markdown: "A😀", truncated: true },
  { limit: 3, markdown: "A😀B", truncated: false },
])("counts Unicode code points with a limit of $limit", async ({ limit, markdown, truncated }) => {
  mocks.handle.mockResolvedValue({ ...response, markdown: "A😀B" })
  await expect(executeParse({ file, maxCharacters: limit })).resolves.toStrictEqual({
    markdown,
    type: "text",
    truncated,
  })
})

it("limits Markdown to 20,000 code points by default", async () => {
  const markdown = "😀".repeat(20_000)
  mocks.handle.mockResolvedValue({ ...response, markdown: `${markdown}x` })
  await expect(executeParse({ file })).resolves.toMatchObject({ markdown, truncated: true })
})

it.each([0, -1, 1.5])("rejects an invalid output limit of %s", (maxCharacters) => {
  expect(() => contextParse({ file, maxCharacters })).toThrow()
  expect(mocks.handle).not.toHaveBeenCalled()
})
