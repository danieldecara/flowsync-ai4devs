const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3333'

export interface ApiErrorItem {
  message: string
  rule?: string
  field?: string
}

export class ApiError extends Error {
  status: number
  errors: ApiErrorItem[]

  constructor(status: number, errors: ApiErrorItem[]) {
    super(errors[0]?.message ?? 'Something went wrong')
    this.status = status
    this.errors = errors
  }
}

async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })

  const body = await response.json().catch(() => null)

  if (!response.ok) {
    const errors: ApiErrorItem[] = Array.isArray(body?.errors)
      ? body.errors
      : [{ message: 'Something went wrong' }]
    throw new ApiError(response.status, errors)
  }

  return body as T
}

export interface AuthUser {
  id: number
  fullName: string | null
  email: string
  createdAt: string
  updatedAt: string
  initials: string
}

interface AuthResponse {
  data: {
    user: AuthUser
    token: string
  }
}

interface ProfileResponse {
  data: AuthUser
}

export function signup(input: {
  fullName: string | null
  email: string
  password: string
  passwordConfirmation: string
}) {
  return apiFetch<AuthResponse>('/api/v1/auth/signup', {
    method: 'POST',
    body: input,
  })
}

export function login(input: { email: string; password: string }) {
  return apiFetch<AuthResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: input,
  })
}

export function getProfile(token: string) {
  return apiFetch<ProfileResponse>('/api/v1/account/profile', { token })
}

export function logout(token: string) {
  return apiFetch<{ message: string }>('/api/v1/account/logout', {
    method: 'POST',
    token,
  })
}
