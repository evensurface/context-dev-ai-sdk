import ContextDev, { type ClientOptions } from "context.dev"

import { snapshotDefaultHeaders } from "./default-headers.js"

export function createClient(clientOptions?: ClientOptions) {
  const options = clientOptions && { ...clientOptions }
  if (options?.fetchOptions) {
    // The SDK spreads fetch options after constructing the request.
    for (const key of ["body", "headers", "method", "signal"]) {
      if (key in options.fetchOptions) {
        throw new TypeError(`Unsupported clientOptions.fetchOptions.${key}`)
      }
    }
    options.fetchOptions = { ...options.fetchOptions }
  }
  if (options?.defaultHeaders) {
    options.defaultHeaders = snapshotDefaultHeaders(options.defaultHeaders)
  }
  if (options?.defaultQuery) options.defaultQuery = { ...options.defaultQuery }

  const client = new ContextDev(options)
  // The SDK appends endpoint paths to the resolved URL before parsing it.
  if (/[?#]/.test(client.baseURL)) {
    throw new TypeError("The Context.dev base URL must be free of query parameters and fragments")
  }
  return client
}
