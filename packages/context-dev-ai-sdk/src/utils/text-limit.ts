import { z } from "zod"

export const maxCharactersSchema = z.int().positive().default(20_000)

// Count code points, but slice at a UTF-16 offset without copying the entire input.
export function truncateText(text: string, limit: number) {
  let end = 0
  let remaining = limit
  for (const character of text) {
    if (remaining === 0) return { text: text.slice(0, end), truncated: true, remaining }
    end += character.length
    remaining--
  }
  return { text, truncated: false, remaining }
}
