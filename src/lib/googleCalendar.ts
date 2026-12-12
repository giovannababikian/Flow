import firebaseConfig from '../../firebase-applet-config.json';
import { dateKey } from './dateUtils.ts';
import { readJsonSafe } from './http.ts';
import type { CalendarEventItem } from './types.ts';

export const SCOPES = ['https://www.googleapis.com/auth/calendar.events.readonly'];

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GisError {
  type: 'popup_failed_to_open' | 'popup_closed' | 'unknown';
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: GisError) => void;
          }) => GisTokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedExpiresAt = 0;
let gisLoadPromise: Promise<void> | null = null;

function isGisReady(): boolean {
  return Boolean(typeof window !== 'undefined' && window.google?.accounts?.oauth2?.initTokenClient);
}

function ensureGisLoaded(): Promise<void> {
  if (isGisReady()) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`
    );

    const startedAt = Date.now();
    const pollForGlobal = () => {
      if (isGisReady()) {
        resolve();
        return;
      }
      if (Date.now() - startedAt > 10_000) {
        gisLoadPromise = null;
        reject(new Error('Tempo esgotado ao carregar o serviço de login do Google.'));
        return;
      }
      window.setTimeout(pollForGlobal, 60);
    };

    if (existing) {
      existing.addEventListener('load', pollForGlobal, { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Falha ao carregar o serviço de login do Google.'));
        },
        { once: true }
      );
      pollForGlobal();
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = pollForGlobal;
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Falha ao carregar o serviço de login do Google.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export function getCachedCalendarToken(): string | null {
  if (!cachedAccessToken) return null;
  if (cachedExpiresAt > 0 && Date.now() >= cachedExpiresAt - 15_000) {
    cachedAccessToken = null;
    cachedExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearCachedCalendarToken(): void {
  cachedAccessToken = null;
  cachedExpiresAt = 0;
}

function makeNamedError(message: string, code: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function requestGisTokenSync(): Promise<{ accessToken: string }> {
  const clientId = firebaseConfig.oAuthClientId;
  const oauth2 = window.google?.accounts?.oauth2;

  if (!clientId) {
    return Promise.reject(new Error('Cliente OAuth do Google Calendar não configurado.'));
  }
  if (!oauth2?.initTokenClient) {
    return Promise.reject(new Error('Serviço de autenticação do Google indisponível no momento.'));
  }

  return new Promise<{ accessToken: string }>((resolve, reject) => {
    let settled = false;

    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES.join(' '),
      callback: (response) => {
        if (settled) return;
        settled = true;

        if (response.error) {
          if (response.error === 'access_denied') {
            reject(makeNamedError('Permissão ao Google Calendar cancelada.', 'POPUP_CLOSED'));
            return;
          }
          reject(
            new Error(
              response.error_description || 'Não foi possível autorizar o acesso ao Google Calendar.'
            )
          );
          return;
        }

        if (!response.access_token) {
          reject(new Error('Não foi possível obter acesso ao Google Calendar.'));
          return;
        }

        const expiresSec = Number(response.expires_in ?? 3600);
        cachedAccessToken = response.access_token;
        cachedExpiresAt = Date.now() + (Number.isFinite(expiresSec) ? expiresSec : 3600) * 1000;
        resolve({ accessToken: cachedAccessToken });
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;

        if (err.type === 'popup_closed') {
          reject(makeNamedError('Login cancelado.', 'POPUP_CLOSED'));
          return;
        }
        if (err.type === 'popup_failed_to_open') {
          reject(
            new Error('Pop-up bloqueado pelo navegador. Permita pop-ups para conectar ao Google Calendar.')
          );
          return;
        }
        reject(new Error(err.message || 'Não foi possível abrir o login do Google.'));
      },
    });

    // Must be called synchronously when GIS is ready so popup blockers allow the window
    client.requestAccessToken({ prompt: 'select_account' });
  });
}

export async function connectGoogleCalendar(): Promise<{ accessToken: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Conecte-se à internet para vincular o Google Calendar.');
  }

  if (isGisReady()) {
    return requestGisTokenSync();
  }

  await ensureGisLoaded();
  return requestGisTokenSync();
}

export async function disconnectGoogleCalendar(): Promise<void> {
  const tokenToRevoke = cachedAccessToken;
  clearCachedCalendarToken();

  if (tokenToRevoke && window.google?.accounts?.oauth2?.revoke) {
    await new Promise<void>((resolve) => {
      window.google!.accounts!.oauth2!.revoke(tokenToRevoke, () => resolve());
    });
  }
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
  summary?: string;
  items?: GoogleCalendarApiEvent[];
}

export async function fetchCalendarEventsForDate(
  targetDate: Date,
  accessToken: string
): Promise<{ events: CalendarEventItem[]; calendarLabel: string | null }> {
  if (cachedExpiresAt > 0 && Date.now() >= cachedExpiresAt - 15_000) {
    clearCachedCalendarToken();
    throw makeNamedError('Sessão do Google Calendar expirada. Reconecte para atualizar.', 'AUTH_EXPIRED');
  }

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
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401 || res.status === 403) {
    clearCachedCalendarToken();
    throw makeNamedError(
      'Sessão do Google Calendar expirada. Reconecte para atualizar.',
      'AUTH_EXPIRED'
    );
  }

  if (!res.ok) {
    throw new Error(`Falha ao consultar Google Calendar (${res.status}).`);
  }

  const data = await readJsonSafe<GoogleCalendarListResponse>(res, 'Google Calendar');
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

  const sorted = events.sort(
    (a, b) => Number(b.allDay) - Number(a.allDay) || a.startMinutes - b.startMinutes
  );
  const calendarLabel = data.summary?.trim() || null;

  return { events: sorted, calendarLabel };
}

const LS_ICS_FALLBACK_PREFIX = 'rhythm_flow_ics_cfg_v1_';

interface LocalIcsConfig {
  icsUrl: string;
  label: string | null;
}

function getLocalIcsConfig(workspaceId: string): LocalIcsConfig | null {
  try {
    const raw = localStorage.getItem(`${LS_ICS_FALLBACK_PREFIX}${workspaceId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalIcsConfig;
    return parsed?.icsUrl ? parsed : null;
  } catch {
    return null;
  }
}

function setLocalIcsConfig(workspaceId: string, cfg: LocalIcsConfig | null): void {
  try {
    const key = `${LS_ICS_FALLBACK_PREFIX}${workspaceId}`;
    if (!cfg) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

async function callStatelessIcsEndpoint(
  icsUrl: string,
  targetDateKey: string,
  tz: string
): Promise<{ events: CalendarEventItem[]; calendarLabel: string | null }> {
  const endpoints = ['/.netlify/functions/gcal-ics', '/api/gcal-ics'];
  let lastError: Error | null = null;

  for (const endpoint of endpoints) {
    const res = await fetch(endpoint, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ icsUrl, date: targetDateKey, tz }),
    });

    if (res.status === 404 || res.status === 405) {
      lastError = new Error(
        `Servidor iCal indisponível neste endereço (${res.status}). Envie os arquivos atualizados (netlify.toml e netlify/functions) ao GitHub/Netlify ou use a aba Entrar com Google.`
      );
      continue;
    }

    const data = await readJsonSafe<{
      ok?: boolean;
      events?: CalendarEventItem[];
      calendarLabel?: string | null;
      error?: string;
    }>(res, 'servidor');

    if (!res.ok) {
      throw new Error(data.error || 'Não foi possível validar esse link do Google Agenda.');
    }

    return {
      events: data.events ?? [],
      calendarLabel: data.calendarLabel ?? null,
    };
  }

  throw lastError ?? new Error('Não foi possível acessar o servidor de agenda.');
}

export async function checkIcsCalendarStatus(
  workspaceId: string
): Promise<{ connected: boolean; label: string | null }> {
  try {
    const res = await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/gcal-ics/status`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const status = await readJsonSafe<{ connected: boolean; label: string | null }>(
        res,
        'servidor'
      );
      if (status.connected) return status;
    }
  } catch {
    // Fall back to local Netlify iCal config
  }

  const local = getLocalIcsConfig(workspaceId);
  if (local) {
    return { connected: true, label: local.label ?? 'Google Agenda (.ics)' };
  }
  return { connected: false, label: null };
}

export async function connectIcsCalendar(
  workspaceId: string,
  icsUrl: string
): Promise<{ label: string | null }> {
  const res = await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/gcal-ics/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ icsUrl }),
  });

  if (res.status === 404 || res.status === 405) {
    // Static / Netlify deployment: validate via Netlify Function and persist URL locally
    const todayKey = dateKey(new Date());
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
    const result = await callStatelessIcsEndpoint(icsUrl, todayKey, tz);
    const label = result.calendarLabel ?? 'Google Agenda (.ics)';
    setLocalIcsConfig(workspaceId, { icsUrl: icsUrl.trim(), label });
    return { label };
  }

  const data = await readJsonSafe<{ ok?: boolean; label?: string | null; error?: string }>(
    res,
    'servidor'
  );
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível vincular esse link do Google Agenda.');
  }
  setLocalIcsConfig(workspaceId, null);
  return { label: data.label ?? null };
}

export async function disconnectIcsCalendar(workspaceId: string): Promise<void> {
  setLocalIcsConfig(workspaceId, null);
  try {
    await fetch(`/api/workspace/${encodeURIComponent(workspaceId)}/gcal-ics`, {
      method: 'DELETE',
    });
  } catch {
    // Ignore when static host has no backend
  }
}

export async function fetchIcsCalendarEventsForDate(
  workspaceId: string,
  targetDate: Date
): Promise<{ events: CalendarEventItem[]; calendarLabel: string | null }> {
  const key = dateKey(targetDate);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  const local = getLocalIcsConfig(workspaceId);

  const res = await fetch(
    `/api/workspace/${encodeURIComponent(workspaceId)}/gcal-ics/events?date=${encodeURIComponent(
      key
    )}&tz=${encodeURIComponent(tz)}`,
    { cache: 'no-store' }
  );

  if ((res.status === 404 || res.status === 405) && local?.icsUrl) {
    const result = await callStatelessIcsEndpoint(local.icsUrl, key, tz);
    if (result.calendarLabel && result.calendarLabel !== local.label) {
      setLocalIcsConfig(workspaceId, { ...local, label: result.calendarLabel });
    }
    return result;
  }

  const data = await readJsonSafe<{
    events?: CalendarEventItem[];
    calendarLabel?: string | null;
    error?: string;
    code?: string;
  }>(res, 'servidor');
  if (!res.ok) {
    if (data.code === 'ICAL_NOT_LINKED') {
      if (local?.icsUrl) {
        return await callStatelessIcsEndpoint(local.icsUrl, key, tz);
      }
      throw makeNamedError(data.error || 'Agenda iCal não vinculada.', 'ICAL_NOT_LINKED');
    }
    throw new Error(data.error || 'Erro ao carregar eventos do Google Agenda.');
  }
  return {
    events: data.events ?? [],
    calendarLabel: data.calendarLabel ?? null,
  };
}

