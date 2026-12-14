import { apiRequest } from "./api.ts"
import { agentApiRequest } from "./agent-api.ts"

type FetchCall = {
  url: string
  init: RequestInit
}

const calls: FetchCall[] = []

function assertEqual<T>(actual: T, expected: T) {
  if (actual !== expected) {
    throw new Error(`Expected ${String(expected)}, received ${String(actual)}`)
  }
}

function assertDeepEqual(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`)
  }
}

globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  calls.push({ url: String(url), init: init ?? {} })

  return {
    ok: true,
    json: async () => ({ ok: true }),
  } as Response
}) as typeof fetch

await apiRequest("/auth/me", { method: "GET" })
await apiRequest("/auth/logout", { method: "POST" })

assertEqual(calls.length, 2)
assertEqual(calls[0].url, "http://localhost:3000/auth/me")
assertEqual(calls[0].init.credentials, "include")
assertDeepEqual(calls[0].init.headers, { "Content-Type": "application/json" })
assertEqual(calls[1].url, "http://localhost:3000/auth/logout")
assertEqual(calls[1].init.credentials, "include")

await agentApiRequest("/agent/seat-recommendations", { method: "POST", body: JSON.stringify({ question: "좌석 추천해줘" }) })
await agentApiRequest("/mcp/seat-layouts/test")
assertEqual(calls[2].url, "http://localhost:3000/agent/seat-recommendations")
assertEqual(calls[2].init.credentials, "include")
assertEqual(calls[3].url, "http://localhost:3000/mcp/seat-layouts/test")

globalThis.fetch = (() => Promise.resolve({ ok: false, json: () => Promise.resolve({ message: ["question must be longer than or equal to 2 characters"] }) } as Response)) as typeof fetch
try {
  await agentApiRequest("/agent/seat-recommendations")
  throw new Error("Expected NestJS validation error")
} catch (error) {
  assertEqual((error as Error).message, "question must be longer than or equal to 2 characters")
}

console.log("shared api tests passed.")
