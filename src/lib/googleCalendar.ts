import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { dateKey } from './dateUtils.ts';
import type { CalendarEventItem } from './types.ts';

export const SCOPES = ['https://www.googleapis.com/auth/calendar.events.readonly'];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initCalendarAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
}

export async function connectGoogleCalendar(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Não foi possível obter acesso ao Google Calendar.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogleCalendar(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export function clearCachedCalendarToken(): void {
  cachedAccessToken = null;
}

interface GoogleCalendarApiEvent {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  htmlLink?: string;
  start?: {
    date?: string;
    dateTime?: string;
  };
  end?: {
    date?: string;
    dateTime?: string;
  };
}

interface GoogleCalendarListResponse {
  items?: GoogleCalendarApiEvent[];
}

export async function fetchCalendarEventsForDate(
  targetDate: Date,
  accessToken: string
): Promise<CalendarEventItem[]> {
  const dayStart = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate(),
    0,
    0,
    0,
    0
  );
  const dayEnd = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate(),
    23,
    59,
    59,
    999
  );
  const targetKey = dateKey(targetDate);

  const params = new URLSearchParams({
    timeMin: dayStart.toISOString(),
    timeMax: dayEnd.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
  });

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401 || res.status === 403) {
    cachedAccessToken = null;
    const err = new Error('Sessão do Google Calendar expirada. Reconecte para atualizar.');
    (err as Error & { code?: string }).code = 'AUTH_EXPIRED';
    throw err;
  }

  if (!res.ok) {
    throw new Error(`Falha ao consultar Google Calendar (${res.status}).`);
  }

  const data = (await res.json()) as GoogleCalendarListResponse;
  const items = data.items ?? [];
  const events: CalendarEventItem[] = [];

  for (const item of items) {
    if (item.status === 'cancelled') continue;
    const title = item.summary?.trim() || 'Compromisso sem título';

    if (item.start?.date) {
      const startDateStr = item.start.date;
      const endDateStr = item.end?.date ?? startDateStr;
      if (targetKey >= startDateStr && targetKey < endDateStr) {
        events.push({
          id: item.id,
          title,
          dateKey: targetKey,
          startMinutes: 0,
          durationMinutes: 24 * 60,
          allDay: true,
          location: item.location,
          htmlLink: item.htmlLink,
        });
      }
      continue;
    }

    if (item.start?.dateTime && item.end?.dateTime) {
      const evStartMs = new Date(item.start.dateTime).getTime();
      const evEndMs = new Date(item.end.dateTime).getTime();
      const clampedStartMs = Math.max(dayStart.getTime(), evStartMs);
      const clampedEndMs = Math.min(dayEnd.getTime() + 1, evEndMs);
      if (clampedEndMs <= clampedStartMs) continue;

      const startMinutes = Math.round((clampedStartMs - dayStart.getTime()) / 60_000);
      const durationMinutes = Math.max(
        15,
        Math.round((clampedEndMs - clampedStartMs) / 60_000)
      );

      events.push({
        id: item.id,
        title,
        dateKey: targetKey,
        startMinutes,
        durationMinutes,
        allDay: false,
        location: item.location,
        htmlLink: item.htmlLink,
      });
    }
  }

  return events.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startMinutes - b.startMinutes);
}
