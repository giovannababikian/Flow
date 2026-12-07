import { motion } from 'motion/react';
import { Cloud, CloudOff, Moon, Plus, RefreshCw, Sun } from 'lucide-react';
import type { AppScreen, SyncStatus } from '../lib/types.ts';

interface TopBarProps {
  screen: AppScreen;
  onNavigate: (s: AppScreen) => void;
  syncStatus: SyncStatus;
  connectedClients: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSync: () => void;
  onQuickAdd: () => void;
}

const NAV_ITEMS: { id: AppScreen; label: string }[] = [
  { id: 'today', label: 'Hoje' },
  { id: 'focus', label: 'Foco' },
];

export function TopBar({
  screen,
  onNavigate,
  syncStatus,
  connectedClients,
  theme,
  onToggleTheme,
  onOpenSync,
  onQuickAdd,
}: TopBarProps) {
  const syncTitle =
    syncStatus === 'offline'
      ? 'Offline'
      : syncStatus === 'pending'
        ? 'Sincronizando alterações'
        : syncStatus === 'syncing'
          ? 'Sincronizando'
          : syncStatus === 'error'
            ? 'Erro de sincronização'
            : connectedClients > 1
              ? `Nuvem ativa · ${connectedClients} dispositivos`
              : 'Nuvem ativa';

  return (
    <header className="sticky top-0 z-30 h-12 border-b border-slate-200/70 bg-white/85 backdrop-blur-md dark:border-slate-800/70 dark:bg-[#090B0F]/85">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate('today')}
          className="shrink-0 whitespace-nowrap font-display text-base font-bold tracking-tight text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
        >
          Rhythm
        </button>

        <nav className="hidden items-center gap-6 md:flex" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative shrink-0 whitespace-nowrap py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'text-slate-950 dark:text-white'
                    : 'text-slate-400 hover:text-slate-800 dark:text-slate-500 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="topbar-nav-line"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-950 dark:bg-white"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onOpenSync}
            className="grid size-10 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-white"
            title={syncTitle}
            aria-label="Nuvem e backups"
          >
            {syncStatus === 'offline' || syncStatus === 'error' ? (
              <CloudOff className="size-4 text-amber-500" />
            ) : syncStatus === 'syncing' ? (
              <RefreshCw className="size-4 animate-spin text-blue-600 dark:text-blue-400" />
            ) : (
              <Cloud className="size-4 text-emerald-600 dark:text-emerald-400" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="grid size-10 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-white"
            aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
            title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          <button
            type="button"
            onClick={onQuickAdd}
            className="ml-1 flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-950 px-3 text-xs font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
            aria-label="Novo bloco"
          >
            <Plus className="size-3.5" />
            <span>Novo</span>
          </button>
        </div>
      </div>
    </header>
  );
}
