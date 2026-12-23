import { vi } from 'vitest'

type Handler = (init: RequestInit) => Response | Promise<Response>

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json', ...headers },
  })
}

export function problem(status: number, detail: string, extra: Record<string, unknown> = {}, headers = {}): Response {
  return json({ status, title: 'Error', detail, ...extra }, status, headers)
}

/**
 * Replaces fetch with a fake backend. Keys are "METHOD /path" (without /api/v1). An unknown
 * route fails the test loudly instead of hanging.
 */
export function mockApi(handlers: Record<string, Handler>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = String(input).replace(/^\/api\/v1/, '')
    const key = `${init.method ?? 'GET'} ${path}`
    const handler = handlers[key]
    if (handler) {
      return handler(init)
    }
    // The notification bell mounts in the app header on every authenticated page, so page tests
    // that do not care about notifications get silent defaults here instead of failing loudly
    // like a truly unknown route would.
    if (key === 'GET /notifications/unread-count') {
      return json({ count: 0 })
    }
    if (key === 'GET /notifications?page=0&size=20') {
      return json({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 })
    }
    throw new Error(`Unexpected request: ${key}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return {
    fetchMock,
    calls(key: string): RequestInit[] {
      return fetchMock.mock.calls
        .filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input).replace(/^\/api\/v1/, '')}` === key)
        .map(([, init]) => init ?? {})
    },
  }
}

export function header(init: RequestInit, name: string): string | undefined {
  return (init.headers as Record<string, string> | undefined)?.[name]
}
