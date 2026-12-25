import ContextDev, { type ClientOptions } from "context.dev"

export type ContextClientOptions = Pick<
  ClientOptions,
  "apiKey" | "baseURL" | "timeout" | "maxRetries" | "fetch"
>

export function createClient({
  apiKey,
  baseURL,
  timeout,
  maxRetries,
  fetch,
}: ContextClientOptions = {}) {
  const client = new ContextDev({ apiKey, baseURL, timeout, maxRetries, fetch })
  // The SDK appends endpoint paths to the resolved URL before parsing it.
  if (/[?#]/.test(client.baseURL)) {
    throw new TypeError("The Context.dev base URL must be free of query parameters and fragments")
  }
  return client
}
