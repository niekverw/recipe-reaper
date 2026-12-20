import { authService } from '../services/authService'
import { userModel } from '../models/userModel'

// Mock the userModel
jest.mock('../models/userModel', () => ({
  UsernameTakenError: class UsernameTakenError extends Error {
    constructor() { super('That username is already taken') }
  },
  EmailTakenError: class EmailTakenError extends Error {
    constructor(message = 'An account with this email already exists') { super(message) }
  },
  userModel: {
    findByEmail: jest.fn(),
    usernameTaken: jest.fn(),
    create: jest.fn()
  }
}))

describe('AuthService', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('validateRegistration', () => {
    it('accepts username + password only', () => {
      expect(authService.validateRegistration('chef-ann', 'password123')).toEqual({ valid: true })
    })

    it('accepts blank optional email and name', () => {
      expect(authService.validateRegistration('chef-ann', 'password123', '', '').valid).toBe(true)
    })

    it('accepts email and name when given', () => {
      expect(authService.validateRegistration('chef-ann', 'password123', 'a@b.com', 'Ann').valid).toBe(true)
    })

    it('requires a username and password', () => {
      expect(authService.validateRegistration('', 'password123').error).toBe('Username and password are required')
      expect(authService.validateRegistration('chef-ann', '').error).toBe('Username and password are required')
      expect(authService.validateRegistration(undefined, 'password123').valid).toBe(false)
    })

    it('rejects an invalid username', () => {
      expect(authService.validateRegistration('a@b', 'password123').valid).toBe(false)
      expect(authService.validateRegistration('ab', 'password123').valid).toBe(false)
      expect(authService.validateRegistration('admin', 'password123').valid).toBe(false)
    })

    it('rejects a malformed email', () => {
      expect(authService.validateRegistration('chef-ann', 'password123', 'nope').valid).toBe(false)
      expect(authService.validateRegistration('chef-ann', 'password123', 'a'.repeat(330) + '@b.com').valid).toBe(false)
    })

    it('rejects a bad display name', () => {
      expect(authService.validateRegistration('chef-ann', 'password123', '', 'x'.repeat(80)).valid).toBe(false)
    })

    it('should reject short password', () => {
      const result = authService.validateRegistration('chef-ann', 'pass')
      expect(result.valid).toBe(false)
      expect(result.error).toBe('Password must be at least 6 characters long')
    })
  })

  describe('registerUser', () => {
    it('should create a new user when username and email are available', async () => {
      const mockUser = { id: '123', email: 'test@example.com', displayName: 'Test User' }

      ;(userModel.usernameTaken as jest.Mock).mockResolvedValue(false)
      ;(userModel.findByEmail as jest.Mock).mockResolvedValue(null)
      ;(userModel.create as jest.Mock).mockResolvedValue(mockUser)

      const result = await authService.registerUser({
        username: 'Chef-Ann',
        email: 'Test@Example.com',
        password: 'password123',
        displayName: 'Test User'
      })

      expect(result).toEqual(mockUser)
      // username/email normalization is the model's job; the service passes raw input through
      expect(userModel.create).toHaveBeenCalledWith({
        username: 'Chef-Ann',
        email: 'Test@Example.com',
        password: 'password123',
        displayName: 'Test User'
      })
    })

    it('skips the email check when no email is given', async () => {
      ;(userModel.usernameTaken as jest.Mock).mockResolvedValue(false)
      ;(userModel.create as jest.Mock).mockResolvedValue({ id: '1' })
      await authService.registerUser({ username: 'chef-ann', password: 'password123' })
      expect(userModel.findByEmail).not.toHaveBeenCalled()
      expect(userModel.create).toHaveBeenCalledWith(expect.objectContaining({ email: undefined, displayName: '' }))
    })

    it('should throw when the username is taken', async () => {
      ;(userModel.usernameTaken as jest.Mock).mockResolvedValue(true)
      await expect(
        authService.registerUser({ username: 'chef-ann', password: 'password123' })
      ).rejects.toThrow('That username is already taken')
      expect(userModel.create).not.toHaveBeenCalled()
    })

    it('should throw error when email already exists', async () => {
      ;(userModel.usernameTaken as jest.Mock).mockResolvedValue(false)
      ;(userModel.findByEmail as jest.Mock).mockResolvedValue({ id: '123', email: 'test@example.com' })

      await expect(
        authService.registerUser({ username: 'chef-ann', email: 'test@example.com', password: 'password123' })
      ).rejects.toThrow('An account with this email already exists')

      expect(userModel.create).not.toHaveBeenCalled()
    })
  })
})
