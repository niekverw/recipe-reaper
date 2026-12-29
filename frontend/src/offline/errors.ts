/** Thrown by apiService when fetch itself fails (offline, DNS, connection refused). */
export class NetworkError extends Error {
  constructor(message = "Can't reach the server. Check your connection.", options?: { cause?: unknown }) {
    super(message)
    this.name = 'NetworkError'
    if (options?.cause !== undefined) (this as { cause?: unknown }).cause = options.cause
  }
}

/** Thrown by apiService for non-2xx responses. `message` is the same user-facing text as before. */
export class ApiError extends Error {
  readonly status: number
  /** Stable machine-readable code from the backend error JSON, when provided */
  readonly code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export function isNetworkError(err: unknown): err is NetworkError {
  return err instanceof NetworkError
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError
}
