// Script to sync all blocked IPs in the database to Cloudflare
import 'dotenv/config'
import { PostgreSQLDatabase } from '../models/database-pg'
import { CloudflareService } from '../services/cloudflareService'

async function syncBlockedIPsToCloudflare() {
  const db = PostgreSQLDatabase.getInstance()
  // Ensure DB is initialized when running this script standalone
  await db.initialize()
  const ips: { ip_address: string }[] = await db.all('SELECT DISTINCT ip_address FROM blocked_ips')
  let success = 0, failed = 0
  for (const { ip_address } of ips) {
    try {
      await CloudflareService.blockIP(ip_address, 'Bulk sync from backend DB')
      console.log(`Synced to Cloudflare: ${ip_address}`)
      success++
    } catch (e) {
      console.error(`Failed to sync ${ip_address}:`, e)
      failed++
    }
  }
  console.log(`Sync complete. Success: ${success}, Failed: ${failed}`)
}

if (require.main === module) {
  syncBlockedIPsToCloudflare()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Sync script failed:', err)
      process.exit(1)
    })
}
