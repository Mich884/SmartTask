/**
 * The app follows the real clock of one time zone, so a day and an hour mean
 * the same thing on the phone and on the laptop.
 */

export interface NowParts {
  /** Local day in the zone, as YYYY-MM-DD. */
  day: string
  hour: number
  minute: number
  /** For example Europe/London. */
  zone: string
  /** For example "London · GMT". */
  zoneLabel: string
}

export function deviceZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function nowIn(zone: string, now: Date): NowParts {
  let parts: Intl.DateTimeFormatPart[] = []
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now)
  } catch {
    parts = []
  }

  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  const hour = Number(get('hour')) % 24

  if (!get('year')) {
    return {
      day: localDay(now),
      hour: now.getHours(),
      minute: now.getMinutes(),
      zone,
      zoneLabel: zone,
    }
  }

  return {
    day: `${get('year')}-${get('month')}-${get('day')}`,
    hour,
    minute: Number(get('minute')),
    zone,
    zoneLabel: zoneLabel(zone, now),
  }
}

export function zoneLabel(zone: string, now: Date): string {
  const city = zone.split('/').pop()?.replace(/_/g, ' ') ?? zone
  try {
    const name =
      new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'short' })
        .formatToParts(now)
        .find((part) => part.type === 'timeZoneName')?.value ?? ''
    return name ? `${city} · ${name}` : city
  } catch {
    return city
  }
}

function localDay(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
