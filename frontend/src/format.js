// Whatcom stores Pacific wall-clock times as text in two shapes:
//   ours:     "12/09/2026, 20:11:17"   (firstSeen, releasedAt, lastUpdated)
//   county's: "2026-12-09 07:19:26.0" (bookingDate, dispositionDate)
// toIso turns both into "2026-12-09T20:11:17" by slicing the text, so nothing
// shifts with the viewer's time zone and Safari (which can't parse the
// county's shape) gets the same result as Chrome.
export function toIso(raw) {
  if (!raw) return ''
  const s = String(raw).trim()
  let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4}),?\s*(\d{2}:\d{2}(?::\d{2})?)?/)
  if (m) return `${m[3]}-${m[1]}-${m[2]}` + (m[4] ? `T${m[4]}` : '')
  m = s.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?/)
  if (m) return m[1] + (m[2] ? `T${m[2]}` : '')
  return ''
}

export function formatDate(raw) {
  const t = toIso(raw)
  if (!t) return raw || ''
  const [y, m, d] = t.slice(0, 10).split('-')
  return `${m}/${d}/${y.slice(2)}`
}

export function formatTime(raw) {
  const t = toIso(raw)
  if (t.length < 16) return ''
  let h = parseInt(t.slice(11, 13), 10)
  const min = t.slice(14, 16)
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12 || 12
  return `${h}:${min} ${ampm}`
}

export function formatDateTime(raw) {
  return raw ? `${formatDate(raw)} ${formatTime(raw)}`.trim() : ''
}

// "Wednesday, December 9" (the year is added for other years).
export function dayHeading(raw) {
  const t = toIso(raw)
  if (!t) return 'Date unknown'
  const d = new Date(`${t.slice(0, 10)}T00:00:00`)
  if (isNaN(d)) return raw
  const opts = { weekday: 'long', month: 'long', day: 'numeric' }
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric'
  return d.toLocaleDateString('en-US', opts)
}

// Milliseconds between two stored times (both read as local wall-clock time).
export function msBetween(start, end) {
  const a = toIso(start), b = toIso(end)
  if (!a || !b) return null
  return new Date(b.length === 10 ? `${b}T00:00:00` : b) - new Date(a.length === 10 ? `${a}T00:00:00` : a)
}
