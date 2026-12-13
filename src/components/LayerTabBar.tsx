import React from 'react';
import { Loader2 } from 'lucide-react';
import type { AdminTier } from '../types/geo';

interface LayerTabBarProps {
  activeTier: AdminTier;
  onSelectTier: (tier: AdminTier) => void;
  loadingTier: AdminTier | null;
  counts: {
    division: number;
    district: number;
    upazila: number;
    union: number;
    village: number;
  };
}

const TABS: Array<{ tier: AdminTier; label: string; shortLabel: string }> = [
  { tier: 'division', label: 'Divisions', shortLabel: 'Div' },
  { tier: 'district', label: 'Districts', shortLabel: 'Dist' },
  { tier: 'upazila', label: 'Upazilas', shortLabel: 'Upaz' },
  { tier: 'union', label: 'Unions', shortLabel: 'Union' },
  { tier: 'village', label: 'Villages', shortLabel: 'Vill' },
];

function formatTabCount(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString('en-US');
}

export const LayerTabBar: React.FC<LayerTabBarProps> = ({
  activeTier,
  onSelectTier,
  loadingTier,
  counts,
}) => {
  return (
    <div
      role="tablist"
      aria-label="Administrative map layer"
      className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-slate-300/70 bg-white/92 p-1 shadow-sm backdrop-blur-md"
    >
      {TABS.map((tab) => {
        const isActive = activeTier === tab.tier;
        const isLoading = loadingTier === tab.tier;
        const count = counts[tab.tier];

        return (
          <button
            key={tab.tier}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelectTier(tab.tier)}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all sm:px-3 ${
              isActive
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900'
            }`}
          >
            {isActive && !isLoading && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            )}
            <span className="sm:hidden">{tab.shortLabel}</span>
            <span className="hidden sm:inline">{tab.label}</span>
            {isLoading ? (
              <Loader2
                className={`h-3 w-3 animate-spin ${
                  isActive ? 'text-emerald-300' : 'text-emerald-600'
                }`}
              />
            ) : (
              <span
                className={`font-mono-num text-[10px] ${
                  isActive ? 'text-slate-300' : 'text-slate-400'
                }`}
              >
                {formatTabCount(count)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
