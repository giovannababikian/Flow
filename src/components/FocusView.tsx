import { Calendar, CheckCircle2, Pause, Play, Plus, RotateCcw, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { HABIT_COLORS } from '../lib/colors.ts';
import {
  blocksForDate,
  dateKey,
  fmtCountdown,
  fmtTime,
  habitStreak,
  weekSummary,
} from '../lib/dateUtils.ts';
import type { CalendarEventItem, HabitColor, PlannerState } from '../lib/types.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

export interface ActiveTimerState {
  title: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  blockId?: string;
  bulletId?: string;
  habitId?: string;
}

interface FocusViewProps {
  state: PlannerState;
  displayDate: Date;
  now: Date;
  timer: ActiveTimerState;
  onSetPreset: (minutes: number, label?: string) => void;
  onCreateCustomTimer: (minutes: number, label: string) => void;
  onDeleteCustomTimer: (id: string) => void;
  onSelectTarget: (
    title: string,
    durationMinutes: number,
    refs?: { blockId?: string; bulletId?: string; habitId?: string }
  ) => void;
  onToggleRun: () => void;
  onResetTimer: () => void;
  onCompleteSession: () => void;
  onOpenNewHabit: () => void;
  todayCalendarEvents: CalendarEventItem[];
  calendarConnected: boolean;
  calendarLoading?: boolean;
  calendarError?: string | null;
  onConnectCalendar: () => void;
}

const DEFAULT_PRESETS = [15, 25, 50];

export function FocusView({
  state,
  displayDate,
  now,
  timer,
  onSetPreset,
  onCreateCustomTimer,
  onDeleteCustomTimer,
  onSelectTarget,
  onToggleRun,
  onResetTimer,
  onCompleteSession,
  onOpenNewHabit,
  todayCalendarEvents,
  calendarConnected,
  calendarLoading = false,
  calendarError = null,
  onConnectCalendar,
}: FocusViewProps) {
  const [creatingTimer, setCreatingTimer] = useState(false);
  const [newMinutes, setNewMinutes] = useState('30');
  const [newLabel, setNewLabel] = useState('');

  const activeKey = dateKey(displayDate);
  const todayBlocks = useMemo(
    () => blocksForDate(state.blocks, displayDate),
    [state.blocks, displayDate]
  );
  const pendingBullets = useMemo(
    () => state.bullets.filter((b) => b.dateKey === activeKey && !b.done && b.type !== 'note'),
    [state.bullets, activeKey]
  );

  const week = useMemo(() => weekSummary(state, displayDate), [state, displayDate]);
  const weekPct = Math.round(
    (week.reduce((a, d) => a + d.done, 0) /
      Math.max(1, week.reduce((a, d) => a + d.total, 0))) *
      100
  );

  const todaySessions = useMemo(
    () => state.focusSessions.filter((s) => s.dateKey === activeKey),
    [state.focusSessions, activeKey]
  );

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const calendarWindow = useMemo(() => {
    const timed = todayCalendarEvents
      .filter((e) => !e.allDay)
      .sort((a, b) => a.startMinutes - b.startMinutes);
    const activeEvent =
      timed.find(
        (e) => e.startMinutes <= nowMin && e.startMinutes + e.durationMinutes > nowMin
      ) ?? null;
    const nextEvent = timed.find((e) => e.startMinutes > nowMin) ?? null;
    const freeMinutes = nextEvent ? Math.max(1, nextEvent.startMinutes - nowMin) : null;
    const suggestedMinutes =
      freeMinutes !== null
        ? freeMinutes >= 15
          ? Math.min(90, Math.floor(freeMinutes / 5) * 5)
          : Math.max(5, freeMinutes)
        : null;
    return { activeEvent, nextEvent, freeMinutes, suggestedMinutes };
  }, [todayCalendarEvents, nowMin]);

  const progress = timer.totalSeconds > 0 ? 1 - timer.remainingSeconds / timer.totalSeconds : 0;
  const radius = 88;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const currentMinutes = Math.round(timer.totalSeconds / 60);

  const handleSaveCustomTimer = (e: FormEvent) => {
    e.preventDefault();
    const mins = Math.max(1, Math.min(360, Math.round(Number(newMinutes))));
    if (!Number.isFinite(mins) || mins <= 0) return;
    const label = newLabel.trim() || `Timer ${mins}`;
    onCreateCustomTimer(mins, label);
    setNewLabel('');
    setNewMinutes('30');
    setCreatingTimer(false);
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      {/* Left: Zen Timer Studio */}
      <div className="space-y-6">
        {/* Preset & Custom Timer Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800/70">
          <h1 className="font-display text-sm font-bold tracking-tight text-slate-950 dark:text-white">
            Foco
          </h1>

          <div className="flex flex-wrap items-center gap-1">
            {DEFAULT_PRESETS.map((m) => {
              const selected =
                currentMinutes === m && !state.customTimers.some((ct) => ct.label === timer.title);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onSetPreset(m)}
                  className={`min-h-[34px] min-w-[36px] rounded-lg px-2.5 text-xs font-semibold tabular-nums transition-colors ${
                    selected
                      ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  {m}
                </button>
              );
            })}

            {state.customTimers.map((ct) => {
              const isSelected = currentMinutes === ct.minutes && timer.title === ct.label;
              return (
                <div key={ct.id} className="flex items-center">
                  <button
                    type="button"
                    onClick={() => onSetPreset(ct.minutes, ct.label)}
                    title={ct.label}
                    className={`min-h-[34px] min-w-[36px] rounded-lg px-2.5 text-xs font-semibold tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    {ct.minutes}
                  </button>
                  {isSelected && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomTimer(ct.id)}
                      className="grid size-6 place-items-center rounded text-slate-400 hover:text-rose-500"
                      aria-label={`Remover timer ${ct.label}`}
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setCreatingTimer((v) => !v)}
              className={`flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                creatingTimer
                  ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
              aria-label="Criar timer personalizado"
            >
              <Plus className="size-3.5" />
              <span>Criar</span>
            </button>
          </div>
        </div>

        {/* Inline Custom Timer Creator */}
        {creatingTimer && (
          <form
            onSubmit={handleSaveCustomTimer}
            className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60"
          >
            <label className="flex min-w-0 flex-1 basis-36 flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Nome (opcional)
              </span>
              <input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Ex.: Sprint, Leitura"
                className="min-h-[38px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-950 outline-none focus:border-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-white"
              />
            </label>

            <label className="flex w-24 flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Minutos
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={newMinutes}
                onChange={(e) => setNewMinutes(e.target.value.replace(/[^0-9]/g, ''))}
                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-950 outline-none focus:border-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-white"
              />
            </label>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setCreatingTimer(false)}
                className="min-h-[38px] rounded-lg px-3 text-xs font-medium text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[38px] rounded-lg bg-slate-950 px-3.5 text-xs font-semibold text-white dark:bg-white dark:text-slate-950"
              >
                Salvar
              </button>
            </div>
          </form>
        )}

        {/* Thin Hairline Circular Countdown */}
        <div className="flex flex-col items-center py-4">
          <div className="relative grid size-52 place-items-center sm:size-56">
            <svg className="size-full -rotate-90" viewBox="0 0 200 200">
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                className="text-slate-100 dark:text-slate-800/80"
              />
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="text-blue-600 transition-[stroke-dashoffset] duration-500 dark:text-blue-400"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <span className="font-display text-5xl font-bold tracking-tight tabular-nums text-slate-950 dark:text-white">
                {fmtCountdown(timer.remainingSeconds)}
              </span>
              <span className="mt-2 line-clamp-2 max-w-[150px] text-xs font-medium text-slate-400 dark:text-slate-500">
                {timer.title}
              </span>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={onResetTimer}
              className="grid size-11 place-items-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label="Reiniciar timer"
              title="Reiniciar"
            >
              <RotateCcw className="size-4" />
            </button>

            <button
              type="button"
              onClick={onToggleRun}
              className="flex min-h-[44px] min-w-[144px] items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.98] dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
            >
              {timer.running ? (
                <>
                  <Pause className="size-4" />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <Play className="size-4" />
                  <span>Iniciar</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onCompleteSession}
              className="grid size-11 place-items-center rounded-xl text-emerald-600 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
              aria-label="Concluir sessão"
              title="Registrar sessão"
            >
              <CheckCircle2 className="size-5" />
            </button>
          </div>
        </div>

        {/* Minimal Google Calendar Free-Window Strip */}
        <div className="border-t border-slate-100 pt-4 dark:border-slate-800/70">
          {calendarConnected ? (
            calendarWindow.activeEvent ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Calendar className="size-3.5 shrink-0" />
                <span className="truncate">
                  Em compromisso:{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    {calendarWindow.activeEvent.title}
                  </strong>{' '}
                  até{' '}
                  <span className="tabular-nums">
                    {fmtTime(
                      calendarWindow.activeEvent.startMinutes +
                        calendarWindow.activeEvent.durationMinutes
                    )}
                  </span>
                </span>
              </div>
            ) : calendarWindow.nextEvent &&
              calendarWindow.freeMinutes !== null &&
              calendarWindow.suggestedMinutes !== null ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Calendar className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span className="truncate">
                    <strong className="font-semibold tabular-nums text-slate-950 dark:text-white">
                      {calendarWindow.freeMinutes} min livres
                    </strong>{' '}
                    até {calendarWindow.nextEvent.title} (
                    <span className="tabular-nums">
                      {fmtTime(calendarWindow.nextEvent.startMinutes)}
                    </span>
                    )
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSetPreset(
                      calendarWindow.suggestedMinutes!,
                      `Até ${calendarWindow.nextEvent!.title}`
                    )
                  }
                  className="min-h-[32px] shrink-0 rounded-lg bg-slate-100 px-3 text-xs font-semibold tabular-nums text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                >
                  Usar {calendarWindow.suggestedMinutes}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
                <Calendar className="size-3.5 shrink-0" />
                <span>Sem compromissos restantes hoje</span>
              </div>
            )
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  Conecte o Google Calendar para usar janelas livres
                </span>
                <GoogleSignInButton
                  compact
                  label="Conectar"
                  onClick={onConnectCalendar}
                  disabled={calendarLoading}
                />
              </div>
              {calendarError && (
                <p className="text-xs text-amber-700 dark:text-amber-300">{calendarError}</p>
              )}
            </div>
          )}
        </div>

        {(todayBlocks.length > 0 || pendingBullets.length > 0) && (
          <div className="border-t border-slate-100 pt-4 dark:border-slate-800/70">
            <p className="mb-2 text-xs font-medium text-slate-400 dark:text-slate-500">
              Vincular atividade
            </p>
            <div className="flex flex-wrap gap-1.5">
              {todayBlocks.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() =>
                    onSelectTarget(b.title, Math.min(90, b.duration), {
                      blockId: b.id,
                      habitId: b.habitId,
                    })
                  }
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    timer.blockId === b.id
                      ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {b.title} · {b.duration}
                </button>
              ))}
              {pendingBullets.slice(0, 4).map((bul) => (
                <button
                  key={bul.id}
                  type="button"
                  onClick={() => onSelectTarget(bul.text, 25, { bulletId: bul.id })}
                  className={`min-h-[34px] max-w-[220px] truncate rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    timer.bulletId === bul.id
                      ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  • {bul.text}
                </button>
              ))}
            </div>
          </div>
        )}

        {todaySessions.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-3 dark:divide-slate-800/60 dark:border-slate-800/70">
            <p className="pb-2 text-xs font-medium text-slate-400 dark:text-slate-500">
              Sessões de hoje
            </p>
            {todaySessions.slice(0, 6).map((s) => (
              <div key={s.id} className="flex items-center justify-between py-2 text-xs">
                <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                  {s.title}
                </span>
                <span className="shrink-0 tabular-nums text-slate-400 dark:text-slate-500">
                  {Math.max(1, Math.round(s.durationSeconds / 60))} ·{' '}
                  {new Date(s.completedAt).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right: Clean Unboxed Habits & Weekly Summary */}
      <aside className="space-y-8 lg:border-l lg:border-slate-200/70 lg:pl-7 dark:lg:border-slate-800/70">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-sm font-bold tracking-tight text-slate-950 dark:text-white">
              Hábitos
            </h2>
            <button
              type="button"
              onClick={onOpenNewHabit}
              className="flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Plus className="size-3.5" />
              <span>Novo</span>
            </button>
          </div>

          {state.habits.length === 0 ? (
            <p className="py-3 text-xs text-slate-400 dark:text-slate-600">
              Nenhum hábito criado.
            </p>
          ) : (
            <div className="space-y-3.5">
              {state.habits.map((h) => {
                const streak = habitStreak(state, h.id, displayDate);
                const pct = Math.min(100, Math.round((streak / 21) * 100));
                const c = HABIT_COLORS[h.color];
                return (
                  <div key={h.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                        <span className={`size-2 shrink-0 rounded-full ${c.dot}`} />
                        <span className="truncate">{h.name}</span>
                      </span>
                      <span className="font-display text-xs font-bold tabular-nums text-slate-950 dark:text-white">
                        {streak}d
                      </span>
                    </div>
                    <div className="h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className={`h-full rounded-full ${c.bg}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="border-t border-slate-100 pt-6 dark:border-slate-800/70">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-display text-sm font-bold tracking-tight text-slate-950 dark:text-white">
              Esta semana
            </h2>
            <span className="font-display text-sm font-bold tabular-nums text-slate-950 dark:text-white">
              {weekPct}%
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {week.map((d) => {
              const colorClass = d.dominantColor
                ? `${HABIT_COLORS[d.dominantColor as HabitColor].bg} ${
                    HABIT_COLORS[d.dominantColor as HabitColor].doneText
                  }`
                : d.isToday
                  ? 'border border-slate-900 text-slate-900 dark:border-white dark:text-white'
                  : 'bg-slate-100 text-slate-400 dark:bg-slate-800/70 dark:text-slate-500';
              return (
                <div key={d.key} className="flex flex-col items-center gap-1.5">
                  <div
                    className={`grid aspect-square w-full place-items-center rounded-lg text-xs font-bold ${colorClass}`}
                  >
                    {d.done > 0 ? '✓' : '·'}
                  </div>
                  <span
                    className={`text-[10px] ${
                      d.isToday
                        ? 'font-bold text-slate-950 dark:text-white'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </aside>
    </div>
  );
}
