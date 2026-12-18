import { Request, Response, NextFunction } from 'express'
import { PostgreSQLDatabase } from '../models/database-pg'
import { CloudflareService } from '../services/cloudflareService'
import { logger } from '../utils/logger'

// Check if we're in development mode
const isDevelopment = process.env.NODE_ENV === 'development'

// Common paths used by hackers/scanners
const SUSPICIOUS_PATHS = [
  // WordPress paths
  '/wp-admin',
  '/wp-login',
  '/wp-content',
  '/wp-includes',
  '/wordpress',
  '/wp-admin/setup-config.php',
  '/wordpress/wp-admin/setup-config.php',

  // Common CMS paths
  '/admin',
  '/administrator',
  '/phpmyadmin',
  '/pma',
  '/mysql',
  '/dbadmin',
  '/webmail',
  '/roundcube',
  '/squirrelmail',
  '/horde',

  // Common vulnerability scan paths
  '/.env',
  '/.git',
  '/.svn',
  '/.DS_Store',
  '/backup',
  '/bak',
  '/old',
  '/config',
  '/configuration',
  '/install',
  '/setup',
  '/test',
  '/demo',
  '/example',

  // SQL injection attempts
  '/union',
  '/select',
  '/script',

  // XSS attempts
  '/script',
  '/javascript',
  '/alert',
  '/onload',
  '/onerror',

  // Directory traversal
  '/../../../',
  '/../../',
  '/../',
  '/..\\',
  '/....//',

  // Common bot/scanner paths
  '/xmlrpc.php',
  '/readme.txt',
  '/changelog.txt',
  '/license.txt',
  '/wp-config.php',
  '/wp-config-sample.php',
]

export async function ipBlocker(req: Request, res: Response, next: NextFunction) {
  // More robust IP detection
  let clientIP = 'unknown'
  
  // First try X-Forwarded-For header (commonly set by proxies)
  const forwardedIps = req.headers['x-forwarded-for']
  if (forwardedIps) {
    // X-Forwarded-For can be comma-separated list - the leftmost is the original client
    clientIP = (Array.isArray(forwardedIps) ? forwardedIps[0] : forwardedIps.split(',')[0]).trim()
  } else {
    // Fall back to standard Express IP detection
    clientIP = req.ip || req.connection.remoteAddress || 'unknown'
  }
  
  // Check if IP is localhost/private IPs
  const isLocalhost = clientIP === '127.0.0.1' ||
                     clientIP === '::1' ||
                     clientIP === '::ffff:127.0.0.1' ||
                     clientIP.startsWith('192.168.') ||
                     clientIP.startsWith('10.') ||
                     (clientIP.startsWith('172.') && 
                      parseInt(clientIP.split('.')[1]) >= 16 && 
                      parseInt(clientIP.split('.')[1]) <= 31) ||
                     clientIP.startsWith('127.')
  
  // Check if path is suspicious
  const isSuspicious = SUSPICIOUS_PATHS.some(suspiciousPath => {
    return req.path.toLowerCase().startsWith(suspiciousPath.toLowerCase())
  })

  // Log additional headers to help diagnose IP detection issues
  // Only log for suspicious paths or blocked IPs to reduce noise
  const shouldLogDetails = isSuspicious || isLocalhost

  if (shouldLogDetails) {
    logger.debug(`🔍 IP Blocker - Client IP: ${clientIP}, Path: ${req.path}, User-Agent: ${req.headers['user-agent']}`)
    logger.debug(`   └─ Express req.ip: ${req.ip || 'undefined'}`)
    logger.debug(`   └─ X-Forwarded-For: ${req.headers['x-forwarded-for'] || 'not set'}`)
    logger.debug(`   └─ Remote Address: ${req.connection.remoteAddress || 'undefined'}`)
  }

  // For localhost/private IPs, allow access but log suspicious attempts
  if (isLocalhost) {
    if (isSuspicious) {
      logger.debug(`⚠️ DEV NOTICE - Suspicious path accessed from localhost/private IP: ${clientIP}`)
      logger.debug(`   └─ Path: ${req.path}`)
      logger.debug(`   └─ User-Agent: ${req.get('User-Agent') || 'Unknown'}`)
      logger.debug(`   └─ This would normally be blocked in production`)
    }
    return next()
  }

  try {
    const db = PostgreSQLDatabase.getInstance()

    // Check if IP is already blocked
    const blockedIP = await db.get('SELECT * FROM blocked_ips WHERE ip_address = $1', [clientIP]) as any
    if (blockedIP) {
      // logger.debug(`🚫 BLOCKED REQUEST - IP: ${clientIP}`)
      // logger.debug(`   └─ Reason: ${blockedIP.blocked_reason}`)
      // logger.debug(`   └─ Total attempts: ${blockedIP.attempt_count}`)
      // logger.debug(`   └─ First blocked: ${blockedIP.blocked_at}`)
      // logger.debug(`   └─ Requested path: ${req.path}`)
      // logger.debug(`   └─ User-Agent: ${req.get('User-Agent') || 'Unknown'}`)
      // logger.debug(`   └─ STATUS: PERMANENT BAN ACTIVE`)
      return res.status(403).json({
        error: 'Access denied',
        //message: 'Your IP address has been permanently blocked due to suspicious activity. If you believe this is an error, please contact the administrator.',
        blocked_since: blockedIP.blocked_at,
        reason: blockedIP.blocked_reason
      })
    }

    // Path check already done above for localhost IPs
    if (isSuspicious) {
      // Block this IP permanently

      await db.run(`
        INSERT INTO blocked_ips (ip_address, blocked_reason, first_attempt_path, attempt_count)
        VALUES ($1, $2, $3, 1)
        ON CONFLICT (ip_address)
        DO UPDATE SET
          attempt_count = blocked_ips.attempt_count + 1,
          blocked_at = CURRENT_TIMESTAMP
        WHERE blocked_ips.ip_address = $1
      `, [clientIP, 'Suspicious path access', req.path])

      // Attempt to block on Cloudflare as well
      try {
        await CloudflareService.blockIP(clientIP, `Blocked by backend for suspicious path: ${req.path}`)
        logger.debug(`🌩️ Cloudflare: IP ${clientIP} block request sent.`)
      } catch (cfErr) {
        logger.error('Cloudflare block error:', cfErr)
      }

      logger.warn(`Security alert: IP blocked for suspicious path access`)
      logger.debug(`🚨 SECURITY ALERT - IP BLOCKED: ${clientIP}`)
      logger.debug(`   └─ Suspicious path accessed: ${req.path}`)
      logger.debug(`   └─ This IP is now permanently banned from the server`)
      logger.debug(`   └─ User-Agent: ${req.get('User-Agent') || 'Unknown'}`)

      return res.status(403).json({
        error: 'Access denied',
        message: 'Your IP address has been permanently blocked due to suspicious activity. Access to this server is not permitted.',
        blocked_at: new Date().toISOString(),
        reason: 'Suspicious path access'
      })
    }

    next()
  } catch (error) {
    logger.error('Error in IP blocker middleware:', error)
    // Continue processing if database error occurs
    next()
  }
}

// Periodic summary of blocked IPs (every 100 requests)
let requestCount = 0
const securityStatusTimer = setInterval(async () => {
  try {
    const db = PostgreSQLDatabase.getInstance()
    const result = await db.get('SELECT COUNT(*) as count FROM blocked_ips') as any
    if (result && result.count > 0) {
      logger.info(`🛡️  Security Status: ${result.count} IP address${result.count === 1 ? '' : 'es'} currently blocked`)
    }
  } catch (error) {
    // Silently ignore errors in the periodic check
  }
}, 300000) // Check every 5 minutes
// Don't keep the process (or Jest) alive just for this periodic summary
securityStatusTimer.unref()

// Utility function to check blocked IPs (for admin use)
export async function getBlockedIPs() {
  try {
    const db = PostgreSQLDatabase.getInstance()
    return await db.all(`
      SELECT ip_address, blocked_reason, blocked_at, first_attempt_path, attempt_count
      FROM blocked_ips
      ORDER BY blocked_at DESC
    `)
  } catch (error) {
    logger.error('Error fetching blocked IPs:', error)
    return []
  }
}

// Utility function to unblock an IP (for admin use)
export async function unblockIP(ipAddress: string) {
  try {
    const db = PostgreSQLDatabase.getInstance()
    await db.run('DELETE FROM blocked_ips WHERE ip_address = $1', [ipAddress])
    logger.info('IP has been unblocked')
    logger.debug(`✅ IP ${ipAddress} has been unblocked`)
    return true
  } catch (error) {
    logger.error('Error unblocking IP:', error)
    return false
  }
}