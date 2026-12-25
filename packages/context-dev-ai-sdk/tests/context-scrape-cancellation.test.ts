import { APIUserAbortError } from "context.dev"
import { expect, it, vi } from "vitest"

import { contextScrape } from "../src/index.js"

it.each([false, true])(
  "cancels the real SDK transport when the AI SDK signal aborts (mutated fetch options: %s)",
  async (mutateFetchOptions) => {
    const controller = new AbortController()
    const fetchOptions = { keepalive: true }
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      controller.abort()
      init?.signal?.throwIfAborted()
      return Response.json({
        url: "https://example.com",
        metadata: {},
        markdown: { data: "# Example", requested: true, success: true },
      })
    })
    const scrape = contextScrape({ clientOptions: { apiKey: null, fetchOptions, fetch } })
    if (!scrape.execute) {
      throw new Error("Scrape tool is not executable")
    }

    if (mutateFetchOptions) {
      Reflect.set(fetchOptions, "signal", new AbortController().signal)
    }

    await expect(
      scrape.execute(
        { url: "https://example.com" },
        { toolCallId: "test-call", messages: [], context: {}, abortSignal: controller.signal },
      ),
    ).rejects.toBeInstanceOf(APIUserAbortError)
    expect(fetch).toHaveBeenCalledTimes(1)
  },
)

it("rejects a fetch signal supplied by an untyped caller", () => {
  expect(() =>
    contextScrape({
      clientOptions: {
        // @ts-expect-error Context.dev reserves fetchOptions.signal.
        fetchOptions: { signal: new AbortController().signal },
      },
    }),
  ).toThrow(/fetchOptions\.signal/)
})
