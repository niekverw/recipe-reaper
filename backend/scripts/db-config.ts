import path from 'path'
import { config as loadEnv } from 'dotenv'

// Mirrors the app's DB config (src/models/database-pg.ts). Tests use recipeapp_test (see src/__tests__/setup.ts),
// so NODE_ENV=test selects that database, unless DB_NAME is explicitly set in the shell.
if (process.env.NODE_ENV === 'test' && !process.env.DB_NAME) process.env.DB_NAME = 'recipeapp_test'
loadEnv({ path: path.join(__dirname, '..', '..', '.env'), quiet: true })
loadEnv({ path: path.join(__dirname, '..', '.env'), quiet: true })

export function pgConfig() {
  return {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    database: process.env.DB_NAME || 'recipeapp',
    user: process.env.DB_USER || 'recipeapp_user',
    password: process.env.DB_PASSWORD || 'recipeapp123'
  }
}
