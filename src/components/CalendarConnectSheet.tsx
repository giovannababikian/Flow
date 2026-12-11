import { Calendar, Link2, Loader2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface CalendarConnectSheetProps {
  loading: boolean;
  error: string | null;
  onConnectOAuth: () => void;
  onConnectIcs: (icsUrl: string) => Promise<void>;
  onClose: () => void;
}

export function CalendarConnectSheet({
  loading,
  error,
  onConnectOAuth,
  onConnectIcs,
  onClose,
}: CalendarConnectSheetProps) {
  const [icsUrl, setIcsUrl] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submittingIcs, setSubmittingIcs] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmitIcs = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = icsUrl.trim();
    if (!trimmed) {
      setLocalError('Cole o link secreto no formato iCal (.ics) do Google Agenda.');
      return;
    }
    setLocalError(null);
    setSubmittingIcs(true);
    try {
      await onConnectIcs(trimmed);
      onClose();
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Não foi possível vincular esse link.'
      );
    } finally {
      setSubmittingIcs(false);
    }
  };

  const displayError = localError || error;

  const content = (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Conectar Google Agenda"
    >
      <div
        className="max-h-[88dvh] w-full max-w-md overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200/80 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />

        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Calendar className="size-4 text-slate-600 dark:text-slate-300" />
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              Vincular Google Agenda
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="Fechar"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmitIcs} className="mt-4 space-y-3">
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Link direto do Google Agenda (.ics)
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Funciona na hora no celular e no computador, sem configurar o Google Cloud.
            </p>
          </div>

          <ol className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
            <li>
              1. Abra{' '}
              <a
                href="https://calendar.google.com/calendar/u/0/r/settings"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-600 underline dark:text-blue-400"
              >
                Configurações do Google Agenda ↗
              </a>{' '}
              (no celular, ative <em>Versão para computador</em> no navegador) e clique na sua
              agenda à esquerda.
            </li>
            <li>
              2. Role até <span className="font-semibold">Integrar agenda</span> e copie o{' '}
              <span className="font-semibold">Endereço secreto no formato iCal</span>.
            </li>
            <li>3. Cole abaixo e toque em vincular:</li>
          </ol>

          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Link2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                type="url"
                value={icsUrl}
                onChange={(e) => {
                  setIcsUrl(e.target.value);
                  if (localError) setLocalError(null);
                }}
                placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-slate-950 focus:bg-white dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:focus:border-white"
              />
            </div>
            <button
              type="submit"
              disabled={submittingIcs}
              className="flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white transition-transform active:scale-95 disabled:opacity-50 dark:bg-white dark:text-slate-950"
            >
              {submittingIcs ? <Loader2 className="size-4 animate-spin" /> : <span>Vincular</span>}
            </button>
          </div>

          {displayError && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              {displayError}
            </p>
          )}
        </form>

        <div className="my-4 flex items-center gap-3 text-[11px] text-slate-400">
          <div className="h-px flex-1 bg-slate-100 dark:bg-slate-800" />
          <span>ou via conta Google (OAuth)</span>
          <div className="h-px flex-1 bg-slate-100 dark:bg-slate-800" />
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Requer origem autorizada no Google Cloud
          </span>
          <GoogleSignInButton
            compact
            label="Entrar com Google"
            onClick={onConnectOAuth}
            disabled={loading || submittingIcs}
          />
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
}
