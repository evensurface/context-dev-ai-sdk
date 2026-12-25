import type { ClientOptions } from "context.dev"

type DefaultHeaders = ClientOptions["defaultHeaders"]

export function snapshotDefaultHeaders(headers: DefaultHeaders): DefaultHeaders {
  if (!headers) return headers
  if (headers instanceof Headers) return new Headers(headers)

  // Preserve the SDK's symbol brand and explicit removals in pre-normalized headers.
  if ("nulls" in headers && headers.nulls instanceof Set && headers.values instanceof Headers) {
    return Object.assign(
      { ...headers },
      {
        values: new Headers(headers.values),
        nulls: new Set(headers.nulls),
      },
    )
  }

  if (Array.isArray(headers)) return headers.map((header) => [...header])
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      Array.isArray(value) ? [...value] : value,
    ]),
  )
}
