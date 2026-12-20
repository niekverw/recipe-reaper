import { Request } from 'express'
import { rateLimit, ipKeyGenerator, Options } from 'express-rate-limit'
import { User } from '../types/user'
import { loginIdentifier } from '../utils/loginIdentifier'

const MINUTES = 60 * 1000
const TOO_MANY = 'Too many attempts. Please try again in a few minutes.'

export const clientIp = (req: Pick<Request, 'ip' | 'socket'>): string => {
  const rawIp = req.ip || req.socket.remoteAddress
  return rawIp ? ipKeyGenerator(rawIp) : 'unknown'
}

/** Builds a limiter with our shared defaults: JSON error body, standard headers, off in tests. */
export function makeLimiter(opts: {
  windowMs: number
  max: number
  key: (req: Request) => string
  message?: string
} & Partial<Pick<Options, 'skipFailedRequests' | 'skipSuccessfulRequests'>>) {
  const { key, message = TOO_MANY, ...rest } = opts
  return rateLimit({
    ...rest,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    keyGenerator: key,
    message: { error: { message } }
  })
}

/** Key for the per-identifier login limiter: the same IP + target account share a bucket. */
export const loginKey = (req: Request): string =>
  `${clientIp(req)}|${loginIdentifier(req.body).toLowerCase()}`

/** Unauthenticated password endpoints (forgot/reset): per IP. Blocks guessing and email spam. */
export const passwordLimiter = makeLimiter({ windowMs: 15 * MINUTES, max: 10, key: clientIp })

/**
 * Login: capped per IP (stops spraying many accounts from one address) and per IP + account
 * (usernames are public, so they're easy targets). Successful logins don't use up either budget.
 */
export const loginIpLimiter = makeLimiter({
  windowMs: 15 * MINUTES, max: 30, key: clientIp, skipSuccessfulRequests: true
})
export const loginLimiter = makeLimiter({
  windowMs: 15 * MINUTES, max: 10, key: loginKey, skipSuccessfulRequests: true
})

/**
 * Register: 5 per hour per IP. Failed requests (validation errors, taken username/email)
 * are not counted, so only accounts actually created use up the budget.
 */
export const registerLimiter = makeLimiter({
  windowMs: 60 * MINUTES, max: 5, key: clientIp, skipFailedRequests: true,
  message: 'Too many sign-ups from this network. Please try again later.'
})

/** Signed-in endpoints are limited per account, not per IP. */
const userKey = (req: Request): string => {
  const user = req.user as User | undefined
  return user?.id ? `user:${user.id}` : `ip:${clientIp(req)}`
}

/** Signed-in account changes (change password / email / delete account): per account, not per IP. */
export const accountChangeLimiter = makeLimiter({ windowMs: 15 * MINUTES, max: 10, key: userKey })

/** Personal data export: heavier than a normal read, so 5 per hour per account. */
export const dataExportLimiter = makeLimiter({ windowMs: 60 * MINUTES, max: 5, key: userKey })

/** Public username availability / suggestion lookups (used by the signup form): per IP. */
export const usernameLookupLimiter = makeLimiter({ windowMs: 15 * MINUTES, max: 60, key: clientIp })
