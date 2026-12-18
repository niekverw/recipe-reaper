/** Compact: 5 -> "5m", 90 -> "1h 30m", 240 -> "4h". Long: 5 -> "5 min", 90 -> "1 h 30 min", 240 -> "4 h". */
export function formatMinutes(total: number, long = false): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  if (long) {
    if (h === 0) return `${m} min`
    return m === 0 ? `${h} h` : `${h} h ${m} min`
  }
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}
