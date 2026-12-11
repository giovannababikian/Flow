import type { CalendarEventItem } from './types.ts';

interface ParsedDateValue {
  isAllDay: boolean;
  dateKey?: string; // YYYY-MM-DD when isAllDay
  timestampMs?: number; // UTC ms when timed
  timeZone: string;
}

interface RawVEvent {
  uid: string;
  recurrenceId?: ParsedDateValue;
  status?: string;
  summary?: string;
  location?: string;
  url?: string;
  dtStart?: ParsedDateValue;
  dtEnd?: ParsedDateValue;
  durationMinutes?: number;
  rrule?: Record<string, string>;
  exDates: Set<string>; // YYYY-MM-DD or timestamp keys
}

const WEEKDAY_MAP: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

const WINDOWS_TO_IANA: Record<string, string> = {
  'E. South America Standard Time': 'America/Sao_Paulo',
  'SA Eastern Standard Time': 'America/Fortaleza',
  'UTC': 'UTC',
  'GMT Standard Time': 'Europe/London',
  'Eastern Standard Time': 'America/New_York',
  'Pacific Standard Time': 'America/Los_Angeles',
  'Central Standard Time': 'America/Chicago',
  'W. Europe Standard Time': 'Europe/Berlin',
};

function resolveTimeZone(rawTz: string | undefined, fallbackTz: string): string {
  if (!rawTz) return fallbackTz;
  const cleaned = rawTz.replace(/^"|"$/g, '').trim();
  const mapped = WINDOWS_TO_IANA[cleaned] ?? cleaned;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: mapped });
    return mapped;
  } catch {
    return fallbackTz;
  }
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function formatInTimeZone(date: Date, timeZone: string): { key: string; minutes: number } {
  if (Number.isNaN(date.getTime())) {
    return { key: '1970-01-01', minutes: 0 };
  }
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const y = get('year');
    const m = get('month');
    const d = get('day');
    const hh = Number(get('hour')) % 24;
    const mm = Number(get('minute'));
    return {
      key: `${y}-${m}-${d}`,
      minutes: hh * 60 + mm,
    };
  } catch {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return {
      key: `${y}-${m}-${d}`,
      minutes: date.getUTCHours() * 60 + date.getUTCMinutes(),
    };
  }
}

function parseDateParts(raw: string): {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  ss: number;
  hasTime: boolean;
  isUtc: boolean;
} | null {
  const trimmed = raw.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    return {
      y: Number(dateOnly[1]),
      m: Number(dateOnly[2]),
      d: Number(dateOnly[3]),
      hh: 0,
      mm: 0,
      ss: 0,
      hasTime: false,
      isUtc: false,
    };
  }
  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/i.exec(trimmed);
  if (!dateTime) return null;
  return {
    y: Number(dateTime[1]),
    m: Number(dateTime[2]),
    d: Number(dateTime[3]),
    hh: Number(dateTime[4]),
    mm: Number(dateTime[5]),
    ss: Number(dateTime[6]),
    hasTime: true,
    isUtc: dateTime[7].toUpperCase() === 'Z',
  };
}

function wallClockToUtcMs(
  y: number,
  m: number,
  d: number,
  hh: number,
  mm: number,
  ss: number,
  timeZone: string
): number {
  const approxUtc = Date.UTC(y, m - 1, d, hh, mm, ss);
  if (!Number.isFinite(approxUtc) || y < 1900 || y > 2200) {
    return approxUtc;
  }
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(approxUtc));

    const get = (type: string) => Number(formatted.find((p) => p.type === type)?.value ?? 0);
    const renderedAsUtc = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour') % 24,
      get('minute'),
      get('second')
    );
    const offsetMs = renderedAsUtc - approxUtc;
    return approxUtc - offsetMs;
  } catch {
    return approxUtc;
  }
}

function parseIcsDateValue(
  rawValue: string,
  params: Record<string, string>,
  fallbackTz: string
): ParsedDateValue | undefined {
  const parts = parseDateParts(rawValue);
  if (!parts) return undefined;

  if (!parts.hasTime || params.VALUE === 'DATE') {
    const key = `${String(parts.y).padStart(4, '0')}-${String(parts.m).padStart(2, '0')}-${String(
      parts.d
    ).padStart(2, '0')}`;
    return {
      isAllDay: true,
      dateKey: key,
      timeZone: fallbackTz,
    };
  }

  if (parts.isUtc) {
    return {
      isAllDay: false,
      timestampMs: Date.UTC(parts.y, parts.m - 1, parts.d, parts.hh, parts.mm, parts.ss),
      timeZone: 'UTC',
    };
  }

  const tz = resolveTimeZone(params.TZID, fallbackTz);
  return {
    isAllDay: false,
    timestampMs: wallClockToUtcMs(parts.y, parts.m, parts.d, parts.hh, parts.mm, parts.ss, tz),
    timeZone: tz,
  };
}

function parseDurationMinutes(raw: string): number | undefined {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(
    raw.trim()
  );
  if (!m) return undefined;
  const weeks = Number(m[1] ?? 0);
  const days = Number(m[2] ?? 0);
  const hours = Number(m[3] ?? 0);
  const mins = Number(m[4] ?? 0);
  const total = ((weeks * 7 + days) * 24 + hours) * 60 + mins;
  return total > 0 ? total : undefined;
}

function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function dayDiff(fromKey: string, toKey: string): number {
  const [y1, m1, d1] = fromKey.split('-').map(Number);
  const [y2, m2, d2] = toKey.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

function weekdayOfKey(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function parseRRule(raw: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      map[part.slice(0, idx).toUpperCase()] = part.slice(idx + 1).toUpperCase();
    }
  }
  return map;
}

function matchesRRuleOnDate(
  startKey: string,
  targetKey: string,
  rrule: Record<string, string>,
  fallbackTz: string
): boolean {
  if (targetKey < startKey) return false;

  if (rrule.UNTIL) {
    const untilParsed = parseIcsDateValue(rrule.UNTIL, {}, fallbackTz);
    const untilKey = untilParsed?.isAllDay
      ? untilParsed.dateKey!
      : untilParsed?.timestampMs !== undefined
        ? formatInTimeZone(new Date(untilParsed.timestampMs), fallbackTz).key
        : undefined;
    if (untilKey && targetKey > untilKey) return false;
  }

  const freq = rrule.FREQ;
  const interval = Math.max(1, Number(rrule.INTERVAL ?? 1) || 1);
  const countLimit = rrule.COUNT ? Math.max(1, Number(rrule.COUNT) || 1) : null;
  const diffDays = dayDiff(startKey, targetKey);

  if (freq === 'DAILY') {
    if (diffDays % interval !== 0) return false;
    const occIndex = diffDays / interval + 1;
    if (countLimit !== null && occIndex > countLimit) return false;
    return true;
  }

  if (freq === 'WEEKLY') {
    const allowedDays = rrule.BYDAY
      ? rrule.BYDAY.split(',')
          .map((token) => WEEKDAY_MAP[token.slice(-2)])
          .filter((n) => n !== undefined)
      : [weekdayOfKey(startKey)];
    const targetWd = weekdayOfKey(targetKey);
    if (!allowedDays.includes(targetWd)) return false;

    const startWd = weekdayOfKey(startKey);
    const startSundayKey = addDaysToKey(startKey, -startWd);
    const targetSundayKey = addDaysToKey(targetKey, -targetWd);
    const weekDiff = Math.round(dayDiff(startSundayKey, targetSundayKey) / 7);
    if (weekDiff < 0 || weekDiff % interval !== 0) return false;

    if (countLimit !== null) {
      // Approximate occurrence count up to targetKey
      let occurrences = 0;
      const maxCheckDays = Math.min(diffDays, 3650);
      for (let d = 0; d <= maxCheckDays; d++) {
        const k = addDaysToKey(startKey, d);
        const wd = weekdayOfKey(k);
        const sunK = addDaysToKey(k, -wd);
        const w = Math.round(dayDiff(startSundayKey, sunK) / 7);
        if (w % interval === 0 && allowedDays.includes(wd)) {
          occurrences++;
          if (occurrences > countLimit) return false;
        }
      }
    }
    return true;
  }

  if (freq === 'MONTHLY') {
    const [sy, sm, sd] = startKey.split('-').map(Number);
    const [ty, tm, td] = targetKey.split('-').map(Number);
    const monthDiff = (ty - sy) * 12 + (tm - sm);
    if (monthDiff < 0 || monthDiff % interval !== 0) return false;

    if (rrule.BYDAY) {
      const token = rrule.BYDAY.split(',')[0];
      const match = /^(-?\d+)?([A-Z]{2})$/.exec(token);
      if (!match) return false;
      const nth = match[1] ? Number(match[1]) : 1;
      const wd = WEEKDAY_MAP[match[2]];
      if (wd === undefined || weekdayOfKey(targetKey) !== wd) return false;
      if (nth > 0) {
        const occInMonth = Math.floor((td - 1) / 7) + 1;
        if (occInMonth !== nth) return false;
      } else {
        const daysInMonth = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
        if (td + 7 <= daysInMonth) return false;
      }
    } else if (td !== sd) {
      return false;
    }

    if (countLimit !== null && monthDiff / interval + 1 > countLimit) return false;
    return true;
  }

  if (freq === 'YEARLY') {
    const [sy, sm, sd] = startKey.split('-').map(Number);
    const [ty, tm, td] = targetKey.split('-').map(Number);
    const yearDiff = ty - sy;
    if (yearDiff < 0 || yearDiff % interval !== 0) return false;
    if (tm !== sm || td !== sd) return false;
    if (countLimit !== null && yearDiff / interval + 1 > countLimit) return false;
    return true;
  }

  return false;
}

export function parseIcsForDate(
  icsContent: string,
  targetDateKey: string,
  clientTimeZone = 'America/Sao_Paulo'
): { events: CalendarEventItem[]; calendarLabel: string | null } {
  const tz = resolveTimeZone(clientTimeZone, 'America/Sao_Paulo');
  const unfolded = icsContent.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  let calendarLabel: string | null = null;
  const rawEvents: RawVEvent[] = [];
  let current: RawVEvent | null = null;

  for (const line of lines) {
    if (!line) continue;
    if (line === 'BEGIN:VEVENT') {
      current = { uid: '', exDates: new Set() };
      continue;
    }
    if (line === 'END:VEVENT') {
      if (current && current.dtStart) {
        rawEvents.push(current);
      }
      current = null;
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const left = line.slice(0, colonIdx);
    const rawValue = line.slice(colonIdx + 1);
    const [propNameRaw, ...paramTokens] = left.split(';');
    const propName = propNameRaw.toUpperCase();

    if (!current) {
      if (propName === 'X-WR-CALNAME') {
        calendarLabel = unescapeIcsText(rawValue) || null;
      }
      continue;
    }

    const params: Record<string, string> = {};
    for (const token of paramTokens) {
      const eq = token.indexOf('=');
      if (eq > 0) {
        params[token.slice(0, eq).toUpperCase()] = token.slice(eq + 1);
      }
    }

    switch (propName) {
      case 'UID':
        current.uid = rawValue.trim();
        break;
      case 'STATUS':
        current.status = rawValue.trim().toUpperCase();
        break;
      case 'SUMMARY':
        current.summary = unescapeIcsText(rawValue);
        break;
      case 'LOCATION':
        current.location = unescapeIcsText(rawValue);
        break;
      case 'URL':
        current.url = rawValue.trim();
        break;
      case 'DTSTART':
        current.dtStart = parseIcsDateValue(rawValue, params, tz);
        break;
      case 'DTEND':
        current.dtEnd = parseIcsDateValue(rawValue, params, tz);
        break;
      case 'DURATION':
        current.durationMinutes = parseDurationMinutes(rawValue);
        break;
      case 'RRULE':
        current.rrule = parseRRule(rawValue);
        break;
      case 'RECURRENCE-ID':
        current.recurrenceId = parseIcsDateValue(rawValue, params, tz);
        break;
      case 'EXDATE':
        for (const exRaw of rawValue.split(',')) {
          const parsed = parseIcsDateValue(exRaw, params, tz);
          if (!parsed) continue;
          const k = parsed.isAllDay
            ? parsed.dateKey!
            : parsed.timestampMs !== undefined
              ? formatInTimeZone(new Date(parsed.timestampMs), tz).key
              : undefined;
          if (k) current.exDates.add(k);
        }
        break;
      default:
        break;
    }
  }

  // Track overridden recurrence instances by UID + dateKey
  const overriddenDates = new Set<string>();
  for (const ev of rawEvents) {
    if (ev.recurrenceId && ev.uid) {
      const k = ev.recurrenceId.isAllDay
        ? ev.recurrenceId.dateKey!
        : ev.recurrenceId.timestampMs !== undefined
          ? formatInTimeZone(new Date(ev.recurrenceId.timestampMs), tz).key
          : undefined;
      if (k) overriddenDates.add(`${ev.uid}::${k}`);
    }
  }

  const dayStartUtcMs = wallClockToUtcMs(
    Number(targetDateKey.slice(0, 4)),
    Number(targetDateKey.slice(5, 7)),
    Number(targetDateKey.slice(8, 10)),
    0,
    0,
    0,
    tz
  );
  const dayEndUtcMs = dayStartUtcMs + 24 * 60 * 60_000;

  const events: CalendarEventItem[] = [];

  for (const ev of rawEvents) {
    try {
      if (ev.status === 'CANCELLED' || !ev.dtStart) continue;
      const title = ev.summary || 'Compromisso sem título';

      if (ev.dtStart.isAllDay) {
        const startKey = ev.dtStart.dateKey!;
        const endKey = ev.dtEnd?.dateKey ?? addDaysToKey(startKey, 1);
        const spanDays = Math.min(366, Math.max(1, dayDiff(startKey, endKey)));

        if (ev.rrule && !ev.recurrenceId) {
          let matched = false;
          for (let offset = 0; offset < spanDays; offset++) {
            const candStart = addDaysToKey(targetDateKey, -offset);
            if (
              !ev.exDates.has(candStart) &&
              !overriddenDates.has(`${ev.uid}::${candStart}`) &&
              matchesRRuleOnDate(startKey, candStart, ev.rrule, tz)
            ) {
              matched = true;
              break;
            }
          }
          if (matched) {
            events.push({
              id: `ics-${ev.uid}-${targetDateKey}`,
              title,
              dateKey: targetDateKey,
              startMinutes: 0,
              durationMinutes: 24 * 60,
              allDay: true,
              location: ev.location,
              htmlLink: ev.url,
            });
          }
        } else if (targetDateKey >= startKey && targetDateKey < endKey) {
          events.push({
            id: `ics-${ev.uid || title}-${targetDateKey}`,
            title,
            dateKey: targetDateKey,
            startMinutes: 0,
            durationMinutes: 24 * 60,
            allDay: true,
            location: ev.location,
            htmlLink: ev.url,
          });
        }
        continue;
      }

      // Timed event
      const startMs = ev.dtStart.timestampMs;
      if (startMs === undefined || !Number.isFinite(startMs)) continue;
      const endMs = ev.dtEnd?.timestampMs ?? startMs + (ev.durationMinutes ?? 60) * 60_000;
      const durationMs = Math.max(15 * 60_000, endMs - startMs);

      if (ev.rrule && !ev.recurrenceId) {
        const origLocal = formatInTimeZone(new Date(startMs), tz);
        const candidates = [targetDateKey, addDaysToKey(targetDateKey, -1)];
        for (const candKey of candidates) {
          if (ev.exDates.has(candKey) || overriddenDates.has(`${ev.uid}::${candKey}`)) continue;
          if (!matchesRRuleOnDate(origLocal.key, candKey, ev.rrule, tz)) continue;

          const occStartMs = wallClockToUtcMs(
            Number(candKey.slice(0, 4)),
            Number(candKey.slice(5, 7)),
            Number(candKey.slice(8, 10)),
            Math.floor(origLocal.minutes / 60),
            origLocal.minutes % 60,
            0,
            tz
          );
          const occEndMs = occStartMs + durationMs;
          const clampedStart = Math.max(dayStartUtcMs, occStartMs);
          const clampedEnd = Math.min(dayEndUtcMs, occEndMs);
          if (clampedEnd <= clampedStart) continue;

          const startMinutes = Math.round((clampedStart - dayStartUtcMs) / 60_000);
          const durationMinutes = Math.max(15, Math.round((clampedEnd - clampedStart) / 60_000));
          events.push({
            id: `ics-${ev.uid}-${candKey}-${startMinutes}`,
            title,
            dateKey: targetDateKey,
            startMinutes,
            durationMinutes,
            allDay: false,
            location: ev.location,
            htmlLink: ev.url,
          });
        }
      } else {
        const clampedStart = Math.max(dayStartUtcMs, startMs);
        const clampedEnd = Math.min(dayEndUtcMs, startMs + durationMs);
        if (clampedEnd <= clampedStart) continue;

        const startMinutes = Math.round((clampedStart - dayStartUtcMs) / 60_000);
        const durationMinutes = Math.max(15, Math.round((clampedEnd - clampedStart) / 60_000));
        events.push({
          id: `ics-${ev.uid || title}-${targetDateKey}-${startMinutes}`,
          title,
          dateKey: targetDateKey,
          startMinutes,
          durationMinutes,
          allDay: false,
          location: ev.location,
          htmlLink: ev.url,
        });
      }
    } catch {
      // Ignore individual malformed VEVENT entries
    }
  }

  const sorted = events.sort(
    (a, b) => Number(b.allDay) - Number(a.allDay) || a.startMinutes - b.startMinutes
  );

  return { events: sorted, calendarLabel };
}
