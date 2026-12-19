import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export function validZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return Boolean(zone);
  } catch {
    return false;
  }
}

// Never let the deployment host's timezone interpret a property's wall clock.
export function siteTime(value: string, zone: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) || !validZone(zone)) return "";
  const instant = fromZonedTime(value, zone);
  if (!Number.isFinite(instant.getTime())) return "";
  const format = (date: Date) => formatInTimeZone(date, zone, "yyyy-MM-dd'T'HH:mm");
  if (format(instant) !== value) return "";
  // A repeated hour is ambiguous without a UTC offset.
  if (
    [-60, -30, 30, 60].some(
      (minutes) => format(new Date(instant.getTime() + minutes * 60_000)) === value,
    )
  )
    return "";
  return instant.toISOString();
}
