import { APIUserAbortError } from "context.dev"
import { expect, it, vi } from "vitest"

import { contextMap } from "../src/index.js"

const input = { domain: "example.com" }
const executionOptions = { toolCallId: "test-call", messages: [], context: {} }

it("sends only supported query parameters to the native map endpoint", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({ domain: "example.com", urls: [] }),
  )
  const mapOptions = {
    domain: "other-example.com",
    headers: { Cookie: "test-cookie" },
    customProxy: { host: "proxy.example.com", port: 8080 },
    includeSubdomains: false,
    maxAgeMs: 0,
    policies: ["policy"],
    zdr: "enabled" as const,
    tags: ["research", "docs"],
    timeoutOpts: { milliseconds: 5000, behavior: "return-partial" as const, extra: true },
    urlRegex: "/docs/",
  }
  const map = contextMap({ clientOptions: { apiKey: "test-api-key", fetch }, mapOptions })
  if (!map.execute) {
    throw new Error("Map tool is not executable")
  }

  mapOptions.policies.pop()
  mapOptions.tags.pop()
  mapOptions.urlRegex = "/blog/"
  mapOptions.timeoutOpts.milliseconds = 1000
  Reflect.set(mapOptions, "zdr", "disabled")
  Reflect.set(mapOptions, "maxLinks", 100)
  await map.execute(input, executionOptions)

  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, request] = fetch.mock.calls[0] ?? []
  const endpoint = new URL(String(url))
  expect(endpoint.pathname).toBe("/v1/web/urls")
  expect(request?.method).toBe("GET")
  expect(Object.fromEntries(endpoint.searchParams)).toEqual({
    domain: "example.com",
    includeSubdomains: "false",
    maxAgeMs: "0",
    maxLinks: "20",
    policies: "policy",
    zdr: "enabled",
    tags: "research,docs",
    "timeoutOpts[milliseconds]": "5000",
    "timeoutOpts[behavior]": "return-partial",
    urlRegex: "/docs/",
  })
})

it("rejects default query parameters before they can reach the native map transport", () => {
  const fetch = vi.fn<typeof globalThis.fetch>()

  expect(() =>
    contextMap({
      clientOptions: {
        apiKey: "test-api-key",
        fetch,
        // @ts-expect-error Map query parameters must pass through mapOptions.
        defaultQuery: { "headers[Cookie]": "test-cookie" },
      },
    }),
  ).toThrow(/clientOptions\.defaultQuery/)
  expect(fetch).not.toHaveBeenCalled()
})

it("cancels the native map transport even if the caller later mutates fetch options", async () => {
  const controller = new AbortController()
  const fetchOptions = { keepalive: true }
  const fetch = vi.fn<typeof globalThis.fetch>(async (_url, request) => {
    controller.abort()
    request?.signal?.throwIfAborted()
    return Response.json({ domain: "example.com", urls: [] })
  })
  const map = contextMap({ clientOptions: { apiKey: "test-api-key", fetchOptions, fetch } })
  if (!map.execute) {
    throw new Error("Map tool is not executable")
  }

  Reflect.set(fetchOptions, "signal", new AbortController().signal)
  await expect(
    map.execute(input, { ...executionOptions, abortSignal: controller.signal }),
  ).rejects.toBeInstanceOf(APIUserAbortError)
  expect(fetch).toHaveBeenCalledTimes(1)
})

it("rejects a fetch signal supplied by an untyped caller", () => {
  expect(() =>
    contextMap({
      clientOptions: {
        // @ts-expect-error Context.dev reserves fetchOptions.signal.
        fetchOptions: { signal: new AbortController().signal },
      },
    }),
  ).toThrow(/fetchOptions\.signal/)
})
