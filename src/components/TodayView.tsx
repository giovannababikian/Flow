import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Calendar,
  CalendarPlus,
  Check,
  Circle,
  Clock,
  Copy,
  ExternalLink,
  GripVertical,
  Minus,
  MoreHorizontal,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { HABIT_COLORS, HABIT_COLOR_KEYS } from '../lib/colors.ts';
import {
  addDays,
  blocksForDate,
  dateKey,
  fmtTime,
  frequencyLabel,
  parseTime,
  sameDay,
  startOfWeek,
} from '../lib/dateUtils.ts';
import type {
  Block,
  BulletItem,
  BulletType,
  CalendarEventItem,
  HabitColor,
  PlannerState,
} from '../lib/types.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface TodayViewProps {
  state: PlannerState;
  displayDate: Date;
  now: Date;
  onSelectDate: (d: Date) => void;
  onToggleBlockDone: (blockId: string) => void;
  onMoveBlockTime: (blockId: string, newStart: number) => void;
  onDuplicateBlock: (block: Block) => void;
  onOpenBlockEditor: (
    block: Block | null,
    startMinutes: number,
    defaultTitle?: string,
    defaultColor?: HabitColor
  ) => void;
  onUpdateDayRange: (start: number, end: number) => void;
  onAddBullet: (type: BulletType, text: string, color?: HabitColor) => void;
  onToggleBullet: (id: string) => void;
  onEditBulletText: (id: string, text: string) => void;
  onChangeBulletColor: (id: string, color: HabitColor) => void;
  onDuplicateBullet: (id: string) => void;
  onMigrateBulletTomorrow: (id: string) => void;
  onDeleteBullet: (id: string) => void;
  onScheduleBullet: (bullet: BulletItem) => void;
  onStartFocus: (
    title: string,
    durationMinutes: number,
    refs?: { blockId?: string; bulletId?: string; habitId?: string }
  ) => void;
  calendarEvents: CalendarEventItem[];
  calendarConnected: boolean;
  calendarLoading: boolean;
  calendarError: string | null;
  onConnectCalendar: () => void;
  onRefreshCalendar: () => void;
  onCreateBulletFromEvent: (event: CalendarEventItem) => void;
}

const BULLET_META: Record<BulletType, { label: string; symbol: string }> = {
  task: { label: 'Tarefa', symbol: '•' },
  priority: { label: 'Prioridade', symbol: '!' },
  event: { label: 'Evento', symbol: '◦' },
  note: { label: 'Nota', symbol: '–' },
};

const BULLET_ORDER: BulletType[] = ['task', 'priority', 'event', 'note'];

export function TodayView({
  state,
  displayDate,
  now,
  onSelectDate,
  onToggleBlockDone,
  onMoveBlockTime,
  onDuplicateBlock,
  onOpenBlockEditor,
  onUpdateDayRange,
  onAddBullet,
  onToggleBullet,
  onEditBulletText,
  onChangeBulletColor,
  onDuplicateBullet,
  onMigrateBulletTomorrow,
  onDeleteBullet,
  onScheduleBullet,
  onStartFocus,
  calendarEvents,
  calendarConnected,
  calendarLoading,
  calendarError,
  onConnectCalendar,
  onRefreshCalendar,
  onCreateBulletFromEvent,
}: TodayViewProps) {
  const [mobilePane, setMobilePane] = useState<'all' | 'bullets' | 'timeline'>('all');
  const [bulletType, setBulletType] = useState<BulletType>('task');
  const [bulletColor, setBulletColor] = useState<HabitColor>('focus');
  const [showCaptureColors, setShowCaptureColors] = useState(false);
  const [bulletInput, setBulletInput] = useState('');
  const [expandedBulletId, setExpandedBulletId] = useState<string | null>(null);
  const [editingBulletId, setEditingBulletId] = useState<string | null>(null);
  const [editingBulletText, setEditingBulletText] = useState('');
  const [selectedCalEventId, setSelectedCalEventId] = useState<string | null>(null);
  const [bulletCreatedForEventId, setBulletCreatedForEventId] = useState<string | null>(null);

  // Timeline drag state
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);
  const [dragPreviewStart, setDragPreviewStart] = useState<number | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ blockId: string; pointerId: number; offset: number } | null>(null);
  const dragPreviewRef = useRef<number | null>(null);

  const activeKey = dateKey(displayDate);
  const isToday = sameDay(displayDate, now);
  const weekDays = useMemo(() => {
    const start = startOfWeek(displayDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [displayDate]);

  const dayBullets = useMemo(
    () =>
      state.bullets
        .filter((b) => b.dateKey === activeKey)
        .sort(
          (a, b) => Number(a.done) - Number(b.done) || a.order - b.order || a.createdAt - b.createdAt
        ),
    [state.bullets, activeKey]
  );

  const dayBlocks = useMemo(
    () => blocksForDate(state.blocks, displayDate),
    [state.blocks, displayDate]
  );

  const visibleBlocks = useMemo(
    () =>
      dayBlocks.filter(
        (b) => b.start < state.dayRange.end && b.start + b.duration > state.dayRange.start
      ),
    [dayBlocks, state.dayRange.end, state.dayRange.start]
  );

  const allDayCalendarEvents = useMemo(
    () => calendarEvents.filter((ev) => ev.allDay),
    [calendarEvents]
  );

  const visibleCalendarEvents = useMemo(
    () =>
      calendarEvents.filter(
        (ev) =>
          !ev.allDay &&
          ev.startMinutes < state.dayRange.end &&
          ev.startMinutes + ev.durationMinutes > state.dayRange.start
      ),
    [calendarEvents, state.dayRange.end, state.dayRange.start]
  );

  const selectedCalendarEvent = useMemo(
    () => calendarEvents.find((ev) => ev.id === selectedCalEventId) ?? null,
    [calendarEvents, selectedCalEventId]
  );

  const doneSet = useMemo(
    () => new Set(state.completions[activeKey] ?? []),
    [state.completions, activeKey]
  );

  const handleBulletInputChange = (val: string) => {
    if (val === '! ') {
      setBulletType('priority');
      setBulletInput('');
      return;
    }
    if (val === '- ') {
      setBulletType('note');
      setBulletInput('');
      return;
    }
    if (val === 'o ' || val === 'O ') {
      setBulletType('event');
      setBulletInput('');
      return;
    }
    if (val === '* ') {
      setBulletType('task');
      setBulletInput('');
      return;
    }
    setBulletInput(val);
  };

  const submitBullet = (e: FormEvent) => {
    e.preventDefault();
    const text = bulletInput.trim();
    if (!text) return;
    onAddBullet(bulletType, text, bulletColor);
    setBulletInput('');
  };

  const rangeSpan = Math.max(60, state.dayRange.end - state.dayRange.start);
  const timelineHeight = Math.max(420, (rangeSpan / 60) * 56);

  const minutesFromPointer = (clientY: number) => {
    const rect = timelineRef.current?.getBoundingClientRect();
    if (!rect || rect.height === 0) return null;
    const ratio = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    return state.dayRange.start + ratio * rangeSpan;
  };

  const beginDrag = (event: ReactPointerEvent<HTMLElement>, block: Block) => {
    if (event.button !== 0 || !timelineRef.current) return;
    const pointerMinute = minutesFromPointer(event.clientY);
    if (pointerMinute === null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      blockId: block.id,
      pointerId: event.pointerId,
      offset: pointerMinute - block.start,
    };
    dragPreviewRef.current = block.start;
    setDraggedBlockId(block.id);
    setDragPreviewStart(block.start);
  };

  const updateDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const pointerMinute = minutesFromPointer(event.clientY);
    const block = state.blocks.find((item) => item.id === drag.blockId);
    if (pointerMinute === null || !block) return;
    const latestStart = state.dayRange.end - block.duration;
    const proposed = Math.round((pointerMinute - drag.offset) / 5) * 5;
    const nextStart = Math.max(state.dayRange.start, Math.min(latestStart, proposed));
    dragPreviewRef.current = nextStart;
    setDragPreviewStart(nextStart);
  };

  const finishDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const finalStart = dragPreviewRef.current;
    if (finalStart !== null) {
      onMoveBlockTime(drag.blockId, finalStart);
    }
    dragRef.current = null;
    dragPreviewRef.current = null;
    setDraggedBlockId(null);
    setDragPreviewStart(null);
  };

  const cancelDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    dragPreviewRef.current = null;
    setDraggedBlockId(null);
    setDragPreviewStart(null);
  };

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const pendingBulletsCount = dayBullets.filter((b) => !b.done).length;
  const showBullets = mobilePane === 'all' || mobilePane === 'bullets';
  const showTimeline = mobilePane === 'all' || mobilePane === 'timeline';

  return (
    <div className="space-y-6">
      {/* Compact Unboxed Date Bar + Week Scroller */}
      <section className="space-y-3 border-b border-slate-200/70 pb-3 dark:border-slate-800/70">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="truncate font-display text-xl font-bold capitalize tracking-tight text-slate-950 sm:text-2xl dark:text-white">
              {displayDate.toLocaleDateString('pt-BR', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              })}
            </h1>
            {(pendingBulletsCount > 0 || visibleBlocks.length > 0) && (
              <span className="shrink-0 text-xs font-medium tabular-nums text-slate-400 dark:text-slate-500">
                {pendingBulletsCount} · {visibleBlocks.length}
              </span>
            )}
          </div>

          {!isToday && (
            <button
              type="button"
              onClick={() => onSelectDate(new Date())}
              className="min-h-[32px] shrink-0 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400"
            >
              Voltar para hoje
            </button>
          )}
        </div>

        {/* Minimal 7-Day Scroller */}
        <div className="grid grid-cols-7 gap-1">
          {weekDays.map((d) => {
            const active = sameDay(d, displayDate);
            const todayMarker = sameDay(d, now);
            const key = dateKey(d);
            const hasActivity =
              state.bullets.some((b) => b.dateKey === key && !b.done) ||
              blocksForDate(state.blocks, d).length > 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectDate(d)}
                className="group flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl py-1 transition-transform active:scale-95"
              >
                <span
                  className={`text-[10px] font-medium uppercase tracking-wide ${
                    active
                      ? 'text-slate-950 dark:text-white'
                      : todayMarker
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {d.toLocaleDateString('pt-BR', { weekday: 'short' }).slice(0, 3)}
                </span>
                <span className="relative grid size-8 place-items-center font-display text-sm font-semibold tabular-nums">
                  {active && (
                    <motion.span
                      layoutId="active-day-pill"
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 rounded-full bg-slate-950 dark:bg-white"
                    />
                  )}
                  <span
                    className={`relative z-10 ${
                      active
                        ? 'text-white dark:text-slate-950'
                        : todayMarker
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-700 group-hover:text-slate-950 dark:text-slate-300 dark:group-hover:text-white'
                    }`}
                  >
                    {d.getDate()}
                  </span>
                </span>
                <span
                  className={`size-1 rounded-full ${
                    hasActivity ? 'bg-blue-600 dark:bg-blue-400' : 'bg-transparent'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Sleek Underline Switch on Mobile */}
        <div className="flex items-center gap-6 border-t border-slate-100 pt-1 lg:hidden dark:border-slate-800/70">
          {[
            { id: 'all', label: 'Tudo' },
            { id: 'bullets', label: `Bullets${pendingBulletsCount ? ` · ${pendingBulletsCount}` : ''}` },
            { id: 'timeline', label: `Linha${visibleBlocks.length ? ` · ${visibleBlocks.length}` : ''}` },
          ].map((tab) => {
            const active = mobilePane === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobilePane(tab.id as 'all' | 'bullets' | 'timeline')}
                className={`relative min-h-[38px] whitespace-nowrap text-xs font-semibold transition-colors ${
                  active
                    ? 'text-slate-950 dark:text-white'
                    : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300'
                }`}
              >
                {tab.label}
                {active && (
                  <motion.span
                    layoutId="mobile-pane-line"
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-slate-950 dark:bg-white"
                  />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Unboxed Split: Timeline + Bullet Notes */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Bullet Notes (First on mobile for rapid capture) */}
        {showBullets && (
          <section className="order-1 min-w-0 lg:order-2 lg:border-l lg:border-slate-200/70 lg:pl-7 dark:lg:border-slate-800/70">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-bold tracking-tight text-slate-950 dark:text-white">
                Bullets
              </h2>
              {dayBullets.length > 0 && (
                <span className="text-xs font-medium tabular-nums text-slate-400">
                  {dayBullets.filter((b) => b.done).length}/{dayBullets.length}
                </span>
              )}
            </div>

            {/* Single-Line Rapid Capture */}
            <form onSubmit={submitBullet} className="mb-3 space-y-2">
              <div className="flex items-center gap-1.5 border-b border-slate-200 pb-1.5 transition-colors focus-within:border-slate-950 dark:border-slate-800 dark:focus-within:border-white">
                <button
                  type="button"
                  onClick={() => {
                    const next =
                      BULLET_ORDER[(BULLET_ORDER.indexOf(bulletType) + 1) % BULLET_ORDER.length];
                    setBulletType(next);
                  }}
                  className="grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  title={`Tipo: ${BULLET_META[bulletType].label} (toque para alternar)`}
                  aria-label={`Tipo ${BULLET_META[bulletType].label}`}
                >
                  {BULLET_META[bulletType].symbol}
                </button>
                <input
                  value={bulletInput}
                  onChange={(e) => handleBulletInputChange(e.target.value)}
                  placeholder={`${BULLET_META[bulletType].label}...`}
                  className="min-h-[38px] min-w-0 flex-1 bg-transparent text-sm text-slate-950 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-600"
                />
                <button
                  type="button"
                  onClick={() => setShowCaptureColors((v) => !v)}
                  className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                  title={`Cor: ${HABIT_COLORS[bulletColor].label}`}
                  aria-label={`Cor ${HABIT_COLORS[bulletColor].label}`}
                  aria-expanded={showCaptureColors}
                >
                  <span className={`size-3 rounded-full ${HABIT_COLORS[bulletColor].dot}`} />
                </button>
                <button
                  type="submit"
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-950 text-white transition-transform active:scale-90 dark:bg-white dark:text-slate-950"
                  aria-label="Adicionar"
                >
                  <Plus className="size-4" />
                </button>
              </div>

              {showCaptureColors && (
                <div className="flex items-center justify-between gap-2 py-1">
                  <div className="flex items-center gap-2.5">
                    {HABIT_COLOR_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setBulletColor(key);
                          setShowCaptureColors(false);
                        }}
                        className={`size-5 rounded-full transition-transform active:scale-90 ${HABIT_COLORS[key].dot} ${
                          bulletColor === key
                            ? 'ring-2 ring-slate-950 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-[#090B0F]'
                            : 'opacity-65 hover:opacity-100'
                        }`}
                        aria-label={`Cor ${HABIT_COLORS[key].label}`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    ! prioridade · - nota · o evento
                  </span>
                </div>
              )}
            </form>

            {/* Clean Bullet Stream */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {dayBullets.length === 0 ? (
                <p className="py-6 text-xs text-slate-400 dark:text-slate-600">
                  Nenhum item para hoje.
                </p>
              ) : (
                <AnimatePresence initial={false}>
                  {dayBullets.map((item) => {
                    const isExpanded = expandedBulletId === item.id;
                    const itemColorKey: HabitColor = item.color ?? 'focus';
                    const itemStyle = HABIT_COLORS[itemColorKey];
                    return (
                      <motion.div
                        key={item.id}
                        layout
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.14 }}
                        className="py-1.5"
                      >
                        <div className="flex min-h-[42px] items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onToggleBullet(item.id)}
                            className="grid size-9 shrink-0 place-items-center rounded-lg transition-transform hover:bg-slate-100 active:scale-90 dark:hover:bg-slate-800"
                            aria-label={item.done ? 'Marcar como pendente' : 'Concluir'}
                          >
                            {item.done ? (
                              <span
                                className={`grid size-[18px] place-items-center rounded ${itemStyle.bg} ${itemStyle.doneText}`}
                              >
                                <Check className="size-3" strokeWidth={3} />
                              </span>
                            ) : item.type === 'priority' ? (
                              <Sparkles className={`size-4 ${itemStyle.text}`} />
                            ) : item.type === 'event' ? (
                              <Circle className={`size-3.5 ${itemStyle.text}`} />
                            ) : item.type === 'note' ? (
                              <Minus className={`size-3.5 ${itemStyle.text}`} />
                            ) : (
                              <span className={`size-2 rounded-full ${itemStyle.dot}`} />
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            {editingBulletId === item.id ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (editingBulletText.trim()) {
                                    onEditBulletText(item.id, editingBulletText.trim());
                                  }
                                  setEditingBulletId(null);
                                }}
                              >
                                <input
                                  autoFocus
                                  value={editingBulletText}
                                  onChange={(e) => setEditingBulletText(e.target.value)}
                                  onBlur={() => {
                                    if (editingBulletText.trim()) {
                                      onEditBulletText(item.id, editingBulletText.trim());
                                    }
                                    setEditingBulletId(null);
                                  }}
                                  className="w-full border-b border-blue-600 bg-transparent py-1 text-sm text-slate-950 outline-none dark:text-white"
                                />
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBulletId(item.id);
                                  setEditingBulletText(item.text);
                                }}
                                className={`w-full text-left text-sm leading-snug ${
                                  item.done
                                    ? 'text-slate-400 line-through dark:text-slate-600'
                                    : item.type === 'priority'
                                      ? 'font-semibold text-slate-950 dark:text-white'
                                      : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {item.text}
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedBulletId((cur) => (cur === item.id ? null : item.id))
                            }
                            className={`grid size-9 shrink-0 place-items-center rounded-lg transition-colors ${
                              isExpanded
                                ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-white'
                                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800'
                            }`}
                            aria-label="Ações"
                            aria-expanded={isExpanded}
                          >
                            <MoreHorizontal className="size-4" />
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="mt-1 space-y-2 pb-1.5 pl-10">
                            <div className="flex items-center gap-2">
                              {HABIT_COLOR_KEYS.map((key) => (
                                <button
                                  key={key}
                                  type="button"
                                  onClick={() => onChangeBulletColor(item.id, key)}
                                  className={`size-4 rounded-full transition-transform active:scale-90 ${HABIT_COLORS[key].dot} ${
                                    itemColorKey === key
                                      ? 'ring-2 ring-slate-950 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-[#090B0F]'
                                      : 'opacity-60 hover:opacity-100'
                                  }`}
                                  aria-label={`Cor ${HABIT_COLORS[key].label}`}
                                />
                              ))}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {!item.done && item.type !== 'note' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setExpandedBulletId(null);
                                      onStartFocus(item.text, 25, { bulletId: item.id });
                                    }}
                                    className="flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    <Play className="size-3" />
                                    <span>Focar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setExpandedBulletId(null);
                                      onScheduleBullet(item);
                                    }}
                                    className="flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    <CalendarPlus className="size-3" />
                                    <span>Agendar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setExpandedBulletId(null);
                                      onMigrateBulletTomorrow(item.id);
                                    }}
                                    className="flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    <ArrowRight className="size-3" />
                                    <span>Amanhã</span>
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedBulletId(null);
                                  onDuplicateBullet(item.id);
                                }}
                                className="flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                              >
                                <Copy className="size-3" />
                                <span>Duplicar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedBulletId(null);
                                  onDeleteBullet(item.id);
                                }}
                                className="flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="size-3" />
                                <span>Excluir</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              )}
            </div>
          </section>
        )}

        {/* Airy Interactive Timeline */}
        {showTimeline && (
          <section className="order-2 min-w-0 lg:order-1">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold tracking-tight text-slate-950 dark:text-white">
                Linha do tempo
              </h2>
              <div className="flex shrink-0 items-center gap-1.5">
                {calendarConnected ? (
                  <button
                    type="button"
                    onClick={onRefreshCalendar}
                    disabled={calendarLoading}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                    title="Atualizar Google Calendar"
                    aria-label="Atualizar Google Calendar"
                  >
                    <RefreshCw className={`size-3.5 ${calendarLoading ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Agenda</span>
                  </button>
                ) : (
                  <GoogleSignInButton
                    compact
                    label="Google Calendar"
                    onClick={onConnectCalendar}
                    disabled={calendarLoading}
                  />
                )}
                <DayRangeEditor
                  start={state.dayRange.start}
                  end={state.dayRange.end}
                  onChange={onUpdateDayRange}
                />
              </div>
            </div>

            {calendarError && (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <span>{calendarError}</span>
                <button
                  type="button"
                  onClick={onConnectCalendar}
                  className="shrink-0 font-semibold underline"
                >
                  Reconectar
                </button>
              </div>
            )}

            {allDayCalendarEvents.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-slate-100 pb-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span className="inline-flex items-center gap-1 text-slate-400 dark:text-slate-500">
                  <Calendar className="size-3.5" />
                  Dia inteiro:
                </span>
                {allDayCalendarEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() =>
                      setSelectedCalEventId((cur) => (cur === ev.id ? null : ev.id))
                    }
                    className={`truncate rounded-md px-2 py-0.5 font-medium transition-colors ${
                      selectedCalEventId === ev.id
                        ? 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200/80 hover:text-slate-700 dark:bg-slate-800/70 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {ev.title}
                  </button>
                ))}
              </div>
            )}

            {selectedCalendarEvent && (
              <div className="mb-4 flex flex-col gap-2.5 rounded-xl border border-slate-200/80 bg-slate-100/80 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                      {selectedCalendarEvent.allDay
                        ? 'Google Calendar · Dia inteiro · Somente leitura'
                        : `Google Calendar · ${fmtTime(selectedCalendarEvent.startMinutes)}–${fmtTime(
                            selectedCalendarEvent.startMinutes +
                              selectedCalendarEvent.durationMinutes
                          )} · Somente leitura`}
                    </p>
                    <p className="mt-0.5 truncate font-display text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {selectedCalendarEvent.title}
                    </p>
                    {selectedCalendarEvent.location && (
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {selectedCalendarEvent.location}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCalEventId(null)}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700"
                    aria-label="Fechar"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onCreateBulletFromEvent(selectedCalendarEvent);
                      setBulletCreatedForEventId(selectedCalendarEvent.id);
                      window.setTimeout(() => setBulletCreatedForEventId(null), 2000);
                    }}
                    className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-950 px-3 text-xs font-semibold text-white transition-transform active:scale-95 dark:bg-white dark:text-slate-950"
                  >
                    <Plus className="size-3.5" />
                    <span>
                      {bulletCreatedForEventId === selectedCalendarEvent.id
                        ? 'Bullet adicionado'
                        : 'Criar bullet'}
                    </span>
                  </button>

                  {!selectedCalendarEvent.allDay &&
                    isToday &&
                    selectedCalendarEvent.startMinutes > nowMin && (
                      <button
                        type="button"
                        onClick={() => {
                          const freeMins = Math.max(
                            5,
                            Math.min(90, selectedCalendarEvent.startMinutes - nowMin)
                          );
                          onStartFocus(`Antes: ${selectedCalendarEvent.title}`, freeMins);
                        }}
                        className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Play className="size-3" />
                        <span>
                          Focar antes ({Math.min(90, selectedCalendarEvent.startMinutes - nowMin)})
                        </span>
                      </button>
                    )}

                  {selectedCalendarEvent.htmlLink && (
                    <a
                      href={selectedCalendarEvent.htmlLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[34px] items-center gap-1 px-2 text-xs font-medium text-slate-500 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
                    >
                      <span>Abrir no Agenda</span>
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            <div
              ref={timelineRef}
              className={`relative mb-3 ml-11 border-l border-slate-200/70 sm:ml-12 dark:border-slate-800/80 ${
                draggedBlockId ? 'select-none' : ''
              }`}
              style={{ height: timelineHeight }}
              onDoubleClick={(e) => {
                const m = minutesFromPointer(e.clientY);
                if (m !== null) onOpenBlockEditor(null, Math.round(m / 15) * 15);
              }}
            >
              {Array.from(
                { length: Math.floor(rangeSpan / 60) + 1 },
                (_, i) => state.dayRange.start + i * 60
              ).map((minute) => {
                const isLast = minute >= state.dayRange.end;
                return (
                  <button
                    key={minute}
                    type="button"
                    onClick={() =>
                      onOpenBlockEditor(
                        null,
                        isLast ? Math.max(state.dayRange.start, minute - 60) : minute
                      )
                    }
                    className={`group absolute left-0 right-0 border-t border-slate-100 text-left transition-colors hover:bg-slate-50/70 dark:border-slate-800/60 dark:hover:bg-slate-900/50 ${
                      isLast ? 'h-5' : 'h-12'
                    }`}
                    style={{ top: `${((minute - state.dayRange.start) / rangeSpan) * 100}%` }}
                    aria-label={`Agendar às ${fmtTime(minute)}`}
                  >
                    <span className="absolute -left-11 w-9 -translate-y-1/2 text-right text-[11px] font-medium tabular-nums text-slate-400 group-hover:text-slate-900 sm:-left-12 sm:w-10 dark:text-slate-600 dark:group-hover:text-slate-200">
                      {fmtTime(minute)}
                    </span>
                  </button>
                );
              })}

              {/* Read-only light-gray Google Calendar background anchors */}
              {visibleCalendarEvents.map((ev) => {
                const clampedStart = Math.max(state.dayRange.start, ev.startMinutes);
                const clampedEnd = Math.min(
                  state.dayRange.end,
                  ev.startMinutes + ev.durationMinutes
                );
                const clampedDuration = Math.max(15, clampedEnd - clampedStart);
                const isSelected = selectedCalEventId === ev.id;
                return (
                  <button
                    key={`gcal-${ev.id}-${ev.startMinutes}`}
                    type="button"
                    onClick={() =>
                      setSelectedCalEventId((cur) => (cur === ev.id ? null : ev.id))
                    }
                    className={`absolute left-2 right-0 z-[5] flex items-center justify-between gap-2 overflow-hidden rounded-xl border px-3 text-left transition-colors sm:left-3 ${
                      isSelected
                        ? 'border-slate-400 bg-slate-200/90 text-slate-800 dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-100'
                        : 'border-slate-200/90 bg-slate-100/85 text-slate-500 hover:bg-slate-200/60 dark:border-slate-800/90 dark:bg-slate-800/45 dark:text-slate-400 dark:hover:bg-slate-800/70'
                    }`}
                    style={{
                      top: `${((clampedStart - state.dayRange.start) / rangeSpan) * 100}%`,
                      height: Math.max(34, (clampedDuration / rangeSpan) * timelineHeight),
                    }}
                    title={`${ev.title} (Google Calendar · somente leitura)`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Calendar className="size-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                      <span className="truncate text-xs font-medium">{ev.title}</span>
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      {fmtTime(ev.startMinutes)}–{fmtTime(ev.startMinutes + ev.durationMinutes)}
                    </span>
                  </button>
                );
              })}

              {visibleBlocks.map((block) => {
                const habit = block.habitId
                  ? state.habits.find((h) => h.id === block.habitId)
                  : undefined;
                const blockColor = block.color ?? habit?.color ?? 'focus';
                const c = HABIT_COLORS[blockColor];
                const isDone = doneSet.has(block.id);
                const renderedStart =
                  draggedBlockId === block.id && dragPreviewStart !== null
                    ? dragPreviewStart
                    : block.start;

                return (
                  <div
                    key={block.id}
                    className={`absolute left-2 right-0 z-10 flex items-center justify-between gap-1 overflow-hidden rounded-xl pr-1.5 transition-shadow sm:left-3 sm:gap-1.5 sm:pr-2 ${
                      draggedBlockId === block.id ? 'z-30 shadow-lg ring-2 ring-blue-600' : ''
                    } ${
                      isDone
                        ? `${c.bg} ${c.doneText}`
                        : `${c.soft} ring-1 ${c.ring} text-slate-950 backdrop-blur-xs dark:text-white`
                    }`}
                    style={{
                      top: `${((renderedStart - state.dayRange.start) / rangeSpan) * 100}%`,
                      height: Math.max(44, (block.duration / rangeSpan) * timelineHeight),
                    }}
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => beginDrag(e, block)}
                      onPointerMove={updateDrag}
                      onPointerUp={finishDrag}
                      onPointerCancel={cancelDrag}
                      className="grid h-full w-7 shrink-0 cursor-grab touch-none place-items-center opacity-45 hover:opacity-100 active:cursor-grabbing sm:w-8"
                      aria-label={`Mover ${block.title}`}
                    >
                      <GripVertical className="size-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenBlockEditor(block, block.start)}
                      className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
                    >
                      <span
                        className={`size-2 shrink-0 rounded-full ${
                          isDone ? 'bg-current opacity-80' : c.dot
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{block.title}</span>
                        <span className="block truncate text-[11px] font-medium tabular-nums opacity-70">
                          {fmtTime(renderedStart)}–{fmtTime(renderedStart + block.duration)} ·{' '}
                          {frequencyLabel(block.days, block.dateOverride)}
                        </span>
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onDuplicateBlock(block)}
                        className="grid size-8 place-items-center rounded-lg bg-white/70 text-slate-700 hover:bg-white dark:bg-slate-950/50 dark:text-slate-200"
                        title="Duplicar"
                        aria-label={`Duplicar ${block.title}`}
                      >
                        <Copy className="size-3.5" />
                      </button>
                      {!isDone && (
                        <button
                          type="button"
                          onClick={() =>
                            onStartFocus(block.title, Math.min(90, block.duration), {
                              blockId: block.id,
                              habitId: block.habitId,
                            })
                          }
                          className="grid size-8 place-items-center rounded-lg bg-white/70 text-slate-700 hover:bg-white dark:bg-slate-950/50 dark:text-slate-200"
                          title="Focar"
                          aria-label={`Focar em ${block.title}`}
                        >
                          <Play className="size-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleBlockDone(block.id)}
                        className={`grid size-8 place-items-center rounded-lg transition-transform active:scale-90 ${
                          isDone
                            ? 'bg-white/25 text-current'
                            : 'bg-white text-slate-900 ring-1 ring-slate-200/80 dark:bg-slate-950 dark:text-white dark:ring-slate-700'
                        }`}
                        title={isDone ? 'Desmarcar' : 'Concluir'}
                        aria-label={isDone ? 'Desmarcar conclusão' : 'Concluir atividade'}
                      >
                        {isDone ? (
                          <Check className="size-3.5" strokeWidth={2.5} />
                        ) : (
                          <Plus className="size-3.5" />
                        )}
                      </button>
                    </div>

                    {draggedBlockId === block.id && (
                      <span className="pointer-events-none absolute right-2 top-1 rounded-md bg-slate-950 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white shadow-md">
                        {fmtTime(renderedStart)}
                      </span>
                    )}
                  </div>
                );
              })}

              {isToday && nowMin >= state.dayRange.start && nowMin <= state.dayRange.end && (
                <div
                  className="pointer-events-none absolute left-0 right-0 z-20"
                  style={{ top: `${((nowMin - state.dayRange.start) / rangeSpan) * 100}%` }}
                >
                  <div className="relative border-t border-blue-600 dark:border-blue-400">
                    <span className="absolute -left-1 -top-1 size-2 rounded-full bg-blue-600 dark:bg-blue-400" />
                    <span className="absolute -top-2.5 right-0 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white dark:bg-blue-500">
                      {fmtTime(nowMin)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function DayRangeEditor({
  start,
  end,
  onChange,
}: {
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(fmtTime(start));
  const [draftEnd, setDraftEnd] = useState(fmtTime(end));

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setDraftStart(fmtTime(start));
          setDraftEnd(fmtTime(end));
          setOpen((v) => !v);
        }}
        className="flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium tabular-nums text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        aria-expanded={open}
      >
        <Clock className="size-3.5" />
        <span>
          {fmtTime(start)}–{fmtTime(end)}
        </span>
      </button>

      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const s = parseTime(draftStart);
            const en = parseTime(draftEnd);
            if (en - s >= 60) {
              onChange(s, en);
              setOpen(false);
            }
          }}
          className="absolute right-0 top-10 z-40 w-60 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          <p className="mb-2.5 text-xs font-semibold text-slate-950 dark:text-white">
            Janela do dia
          </p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Início
              <input
                type="time"
                step={300}
                value={draftStart}
                onChange={(e) => setDraftStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
            <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Fim
              <input
                type="time"
                step={300}
                value={draftEnd}
                onChange={(e) => setDraftEnd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>
          </div>
          <button
            type="submit"
            className="mt-3 min-h-[36px] w-full rounded-lg bg-slate-950 text-xs font-semibold text-white dark:bg-white dark:text-slate-950"
          >
            Aplicar
          </button>
        </form>
      )}
    </div>
  );
}
