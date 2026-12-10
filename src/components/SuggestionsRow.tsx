import { Calendar, Clock, Heart, Sparkles } from 'lucide-react';
import type { ActiveView } from '../types/vault';
import type { VaultStats } from '../utils/vault';

interface SuggestionsRowProps {
  activeView: ActiveView;
  stats: VaultStats;
  onSelectView: (view: ActiveView) => void;
}

export function SuggestionsRow({
  activeView,
  stats,
  onSelectView,
}: SuggestionsRowProps) {
  const cards: Array<{
    id: ActiveView;
    title: string;
    subtitle: string;
    gradient: string;
    icon: typeof Calendar;
  }> = [
    {
      id: 'on-this-day',
      title: 'On this day',
      subtitle: `${stats.onThisDayCount} ${
        stats.onThisDayCount === 1 ? 'entry' : 'entries'
      } from today's date`,
      gradient: 'from-violet-600 via-purple-500 to-pink-500',
      icon: Calendar,
    },
    {
      id: 'recent',
      title: 'Recent uploads',
      subtitle: `${stats.recentCount} latest ${
        stats.recentCount === 1 ? 'entry' : 'entries'
      }`,
      gradient: 'from-fuchsia-600 via-pink-500 to-orange-500',
      icon: Clock,
    },
    {
      id: 'favorites',
      title: 'Favorites',
      subtitle: `${stats.favoritesCount} loved ${
        stats.favoritesCount === 1 ? 'entry' : 'entries'
      }`,
      gradient: 'from-purple-600 via-fuchsia-500 to-rose-500',
      icon: Heart,
    },
  ];

  return (
    <section aria-labelledby="suggestions-heading" className="space-y-3.5">
      <div className="flex items-center gap-2 text-sm font-semibold text-purple-100">
        <Sparkles className="w-4 h-4 text-fuchsia-300 shrink-0" aria-hidden="true" />
        <h2 id="suggestions-heading">Suggestions for you</h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          const isSelected = activeView === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() =>
                onSelectView(isSelected ? 'home' : card.id)
              }
              aria-pressed={isSelected}
              className={`group relative overflow-hidden rounded-2xl p-5 text-left bg-gradient-to-br ${card.gradient} transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-fuchsia-950/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                isSelected ? 'ring-2 ring-white/90 shadow-lg shadow-fuchsia-950/60' : ''
              }`}
            >
              <div className="relative z-10 flex flex-col justify-between min-h-[104px] gap-4">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-white">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <div className="text-lg font-bold text-white tracking-tight">
                    {card.title}
                  </div>
                  <div className="text-xs font-medium text-white/90 mt-0.5 tabular-nums">
                    {card.subtitle}
                  </div>
                </div>
              </div>
              <div
                className="pointer-events-none absolute -right-6 -bottom-6 w-28 h-28 rounded-full bg-white/10 blur-xl group-hover:bg-white/20 transition-colors"
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
