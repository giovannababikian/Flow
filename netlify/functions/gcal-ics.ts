import { parseIcsForDate } from '../../src/lib/icsParser.ts';

function validateGoogleIcalUrl(raw: string): string | null {
  const cleaned = (raw || '')
    .trim()
    .replace(/^[<"']+|[>"']+$/g, '')
    .replace(/^webcal:\/\//i, 'https://')
    .replace(/^http:\/\//i, 'https://');
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const isGoogleHost =
      host === 'calendar.google.com' ||
      host.endsWith('.google.com') ||
      host.endsWith('.googleusercontent.com');
    if (!isGoogleHost) return null;
    if (!parsed.pathname.includes('/ical/') && !parsed.pathname.toLowerCase().endsWith('.ics')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function json(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return json(405, { error: 'Método não permitido.' });
  }

  let body: { icsUrl?: unknown; date?: unknown; tz?: unknown };
  try {
    body = (await req.json()) as { icsUrl?: unknown; date?: unknown; tz?: unknown };
  } catch {
    return json(400, { error: 'Corpo da requisição inválido.' });
  }

  const validatedUrl = validateGoogleIcalUrl(String(body.icsUrl ?? ''));
  if (!validatedUrl) {
    return json(400, {
      error:
        'Cole o "Endereço secreto no formato iCal" (.ics) do Google Agenda, não o link normal da página.',
    });
  }

  const rawDate = String(body.date ?? '').trim();
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);
  const tz = String(body.tz ?? 'America/Sao_Paulo').trim() || 'America/Sao_Paulo';

  try {
    const response = await fetch(validatedUrl, {
      cache: 'no-store',
      headers: {
        Accept: 'text/calendar, text/plain, */*',
        'User-Agent': 'Mozilla/5.0 (compatible; RhythmFlow/1.0)',
      },
      signal: AbortSignal.timeout(20_000),
    });

    if (!response.ok) {
      return json(400, {
        error: `Não foi possível acessar esse link do Google Agenda (${response.status}). Confira se copiou o endereço secreto completo.`,
      });
    }

    const text = await response.text();
    if (!text.includes('BEGIN:VCALENDAR')) {
      return json(400, {
        error: 'O link informado não retornou um calendário iCal (.ics) válido.',
      });
    }

    const { events, calendarLabel } = parseIcsForDate(text, targetDate, tz);
    return json(200, {
      ok: true,
      events,
      calendarLabel: calendarLabel ?? 'Google Agenda (.ics)',
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return json(isTimeout ? 504 : 502, {
      error: isTimeout
        ? 'O Google Agenda demorou muito para responder. Tente novamente em instantes.'
        : 'Não foi possível validar o link do Google Agenda agora. Verifique sua conexão.',
    });
  }
};
