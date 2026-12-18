const monthDayFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

/** Formats a date string as e.g. "Mar 5 '24". Returns '' for invalid dates. */
export function formatDateShort(dateStr: string): string {
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return ''
  return `${monthDayFormatter.format(d)} '${String(d.getFullYear()).slice(-2)}`
}
