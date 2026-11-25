export function formatDate(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Not available'
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Helsinki',
  }).format(new Date(value))
}
export const formatNumber = (value: number | undefined) =>
  value === undefined ? '—' : new Intl.NumberFormat('en-GB').format(value)
export const fact = (value: string | number | null | undefined) =>
  value === null || value === undefined || value === '' ? 'Not provided' : String(value)
