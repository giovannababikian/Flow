import { motion } from 'motion/react';
import { CheckSquare, Timer } from 'lucide-react';
import type { AppScreen } from '../lib/types.ts';

interface BottomNavProps {
  screen: AppScreen;
  onNavigate: (s: AppScreen) => void;
  pendingBulletsCount: number;
}

const TABS: { id: AppScreen; label: string; icon: typeof CheckSquare }[] = [
  { id: 'today', label: 'Hoje', icon: CheckSquare },
  { id: 'focus', label: 'Foco', icon: Timer },
];

export function BottomNav({ screen, onNavigate, pendingBulletsCount }: BottomNavProps) {
  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200/70 bg-white/90 pb-safe backdrop-blur-md md:hidden dark:border-slate-800/70 dark:bg-[#090B0F]/90"
      aria-label="Navegação móvel"
    >
      <div className="grid h-14 grid-cols-2 items-center">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = screen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              className={`relative flex h-full flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 ${
                active
                  ? 'text-slate-950 dark:text-white'
                  : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="bottom-nav-indicator"
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute top-0 h-0.5 w-10 rounded-full bg-slate-950 dark:bg-white"
                />
              )}
              <div className="relative">
                <Icon className="size-[19px]" strokeWidth={active ? 2.25 : 1.75} />
                {tab.id === 'today' && pendingBulletsCount > 0 && (
                  <span className="absolute -right-2.5 -top-1 text-[10px] font-bold tabular-nums text-blue-600 dark:text-blue-400">
                    {pendingBulletsCount > 9 ? '9+' : pendingBulletsCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
