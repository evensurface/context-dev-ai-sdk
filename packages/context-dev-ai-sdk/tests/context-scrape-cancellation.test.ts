import { APIUserAbortError } from "context.dev"
import { assert, expect, it, vi } from "vitest"

import { contextScrape } from "../src/index.js"

it("cancels the real SDK transport when the AI SDK signal aborts", async () => {
  const controller = new AbortController()
  const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
    controller.abort()
    init?.signal?.throwIfAborted()
    return Response.json({
      url: "https://example.com",
      metadata: {},
      markdown: { data: "# Example", requested: true, success: true },
    })
  })
  const scrape = contextScrape({ clientOptions: { apiKey: null, fetch } })
  assert(scrape.execute)

  await expect(
    scrape.execute(
      { url: "https://example.com" },
      { toolCallId: "test-call", messages: [], context: {}, abortSignal: controller.signal },
    ),
  ).rejects.toBeInstanceOf(APIUserAbortError)
  expect(fetch).toHaveBeenCalledTimes(1)
})
