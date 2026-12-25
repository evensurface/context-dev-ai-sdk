import { APIUserAbortError } from "context.dev"
import { assert, expect, it } from "vitest"

import { contextSearch } from "../src/index.js"

it("cancels the search transport when the AI SDK signal aborts", async () => {
  const controller = new AbortController()
  const search = contextSearch({
    clientOptions: {
      apiKey: null,
      fetch: async (_input, init) => {
        controller.abort()
        init?.signal?.throwIfAborted()
        return Response.json({ results: [] })
      },
    },
  })

  assert(search.execute)

  await expect(
    search.execute(
      { query: "TypeScript" },
      { toolCallId: "test-call", messages: [], context: {}, abortSignal: controller.signal },
    ),
  ).rejects.toBeInstanceOf(APIUserAbortError)
})
