import '@testing-library/jest-dom'
import { vi } from 'vitest'
import { configure } from '@testing-library/react'

// Default 1000ms findBy* timeout is too tight when the suite runs under CPU load
// (e.g. alongside backend tests) and user.type() is slow; this caused flaky failures.
configure({ asyncUtilTimeout: 5000 })

// Mock fetch for tests
;(globalThis as any).fetch = vi.fn()

// Mock window.confirm
Object.defineProperty(window, 'confirm', {
  writable: true,
  value: vi.fn().mockImplementation(() => true),
})

// jsdom does not implement matchMedia; provide a guarded no-op mock
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }),
  })
}

// Mock console methods to reduce noise in tests
const originalConsole = { ...console }
;(globalThis as any).console = {
  ...originalConsole,
  error: vi.fn(),
  warn: vi.fn(),
  log: vi.fn(),
}