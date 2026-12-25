import { APIUserAbortError } from "context.dev"
import { expect, it } from "vitest"

import { contextSearch } from "../src/index.js"

it("cancels the search transport when the AI SDK signal aborts", async () => {
  const controller = new AbortController()
  const fetchOptions = { keepalive: true }
  const search = contextSearch({
    clientOptions: {
      apiKey: null,
      fetchOptions,
      fetch: async (_input, init) => {
        controller.abort()
        init?.signal?.throwIfAborted()
        return Response.json({ results: [] })
      },
    },
  })

  if (!search.execute) {
    throw new Error("Search tool is not executable")
  }

  // Untyped mutation after construction must not replace the signal used by the transport.
  Reflect.set(fetchOptions, "signal", new AbortController().signal)

  await expect(
    search.execute(
      { query: "TypeScript" },
      { toolCallId: "test-call", messages: [], context: {}, abortSignal: controller.signal },
    ),
  ).rejects.toBeInstanceOf(APIUserAbortError)
})

it("rejects a fetch signal supplied by an untyped caller", () => {
  expect(() =>
    contextSearch({
      clientOptions: {
        // @ts-expect-error Context.dev reserves fetchOptions.signal.
        fetchOptions: { signal: new AbortController().signal },
      },
    }),
  ).toThrow(/fetchOptions\.signal/)
})
