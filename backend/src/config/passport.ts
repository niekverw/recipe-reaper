import passport from 'passport'
import { Strategy as LocalStrategy } from 'passport-local'
import { Strategy as GoogleStrategy, Profile } from 'passport-google-oauth20'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { userModel, mapUserRowToUser } from '../models/userModel'
import { loginIdentifier } from '../utils/loginIdentifier'
import { authService } from '../services/authService'
import { isGoogleEnabled } from '../utils/googleConfig'

const INVALID_LOGIN = 'Invalid username/email or password'
// bcrypt hash (cost 12) of a random string; only used to equalize timing for unknown accounts
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12)

// Configure Local Strategy
passport.use(new LocalStrategy(
  {
    usernameField: 'identifier',
    passwordField: 'password'
  },
  async (identifier: string, password: string, done) => {
    try {
      const id = loginIdentifier({ identifier })
      if (!id || typeof password !== 'string') {
        return done(null, false, { message: INVALID_LOGIN })
      }

      const user = await userModel.findByLoginIdentifier(id)
      // Google-only accounts have no password. Compare against a dummy hash when there is
      // nothing to check, so response time doesn't reveal whether the account exists.
      const isValid = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH)
      if (!user || !user.password_hash || !isValid) {
        return done(null, false, { message: INVALID_LOGIN })
      }

      // Convert user row to user object
      return done(null, mapUserRowToUser(user))
    } catch (error) {
      return done(error)
    }
  }
))

if (isGoogleEnabled()) {
  passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    callbackURL: process.env.GOOGLE_CALLBACK_URL ||
      (process.env.NODE_ENV === 'production'
        ? 'https://recipereaper.app/api/auth/google/callback'
        : 'http://localhost:3001/api/auth/google/callback')
  }, async (accessToken: string, refreshToken: string, profile: Profile, done: (error: any, user?: any) => void) => {
    try {
      const email = profile.emails?.[0]?.value
      if (!email) {
        return done(new Error('No email found in Google profile'), null)
      }
      const fullName = [profile.name?.givenName, profile.name?.familyName].filter(Boolean).join(' ')
      // The name is only used for a new account; googleSignIn never overwrites an existing one
      const user = await authService.googleSignIn({ email, googleId: profile.id, displayName: profile.displayName || fullName })

      // Convert to User object for session
      done(null, mapUserRowToUser(user))
    } catch (error) {
      done(error, null)
    }
  }))
}

// Serialize user for session
passport.serializeUser((user: any, done) => {
  done(null, user.id)
})

// Deserialize user from session
passport.deserializeUser(async (id: string, done) => {
  try {
    const user = await userModel.findById(id)
    if (!user) {
      return done(null, false)
    }

    done(null, mapUserRowToUser(user))
  } catch (error) {
    done(error)
  }
})

export default passport