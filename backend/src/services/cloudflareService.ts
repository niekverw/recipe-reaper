// CloudflareService.ts
// Service for interacting with Cloudflare API to block IPs
import axios from 'axios'

const CLOUDFLARE_API_TOKEN = process.env.CLOUDFLARE_API_TOKEN
const CLOUDFLARE_ZONE_ID = process.env.CLOUDFLARE_ZONE_ID
const CLOUDFLARE_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID

if (!CLOUDFLARE_API_TOKEN) {
  console.warn('CLOUDFLARE_API_TOKEN not set. Cloudflare IP blocking will be disabled.')
}

export class CloudflareService {
  // Option 2: Simpler API for IP Access Rules (zone-level)
    static async blockIP(ip: string, notes = 'Blocked by backend') {
    if (!CLOUDFLARE_API_TOKEN || !CLOUDFLARE_ZONE_ID) {
        throw new Error('Missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ZONE_ID')
    }

    const url = `https://api.cloudflare.com/client/v4/zones/${CLOUDFLARE_ZONE_ID}/firewall/access_rules/rules`
    const body = {
        mode: 'block',
        configuration: { target: 'ip', value: ip },
        notes
    }

    try {
        const res = await axios.post(url, body, {
        headers: {
            Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
            'Content-Type': 'application/json'
        },
        timeout: 10000
        })

        // CRITICAL: Cloudflare returns 200 even on failure
        if (!res.data.success) {
        const errors = res.data.errors?.map((e: any) => e.message).join(', ')
        throw new Error(`Cloudflare API error: ${errors || 'Unknown error'}`)
        }

        return res.data.result
    } catch (err: any) {
        if (err.response?.data) {
        console.error('Cloudflare blockIP error:', err.response.data)
        } else {
        console.error('Cloudflare blockIP error:', err.message)
        }
        throw err
    }
    }
}
