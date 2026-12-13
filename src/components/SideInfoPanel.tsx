import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  MapPin,
  RotateCcw,
  Search,
  Shuffle,
  X,
} from 'lucide-react';
import type { AdminFeature, AdminLevel, AdminTier, VillagePoint } from '../types/geo';
import { formatArea, formatPopulation, pluralize } from '../utils/format';

export interface GeoHighlight {
  label: string;
  tag: string;
  targetName: string;
  targetTier: Exclude<AdminTier, 'village'>;
}

const BANGLADESH_HIGHLIGHTS: GeoHighlight[] = [
  { label: 'Tetulia', tag: 'Northernmost', targetName: 'Tetulia', targetTier: 'upazila' },
  { label: 'Teknaf', tag: 'Southernmost', targetName: 'Teknaf', targetTier: 'upazila' },
  { label: 'Rangamati', tag: 'Largest Dist.', targetName: 'Rangamati', targetTier: 'district' },
  { label: 'Narayanganj', tag: 'Smallest Dist.', targetName: 'Narayanganj', targetTier: 'district' },
];

interface SideInfoPanelProps {
  activeTier: AdminTier;
  isScoped: boolean;
  selectedDivision: AdminFeature | null;
  selectedDistrict: AdminFeature | null;
  selectedUpazila: AdminFeature | null;
  selectedUnion: AdminFeature | null;
  selectedVillage: VillagePoint | null;
  polygonItems: AdminFeature[];
  villageItems: VillagePoint[];
  totalCounts: {
    division: number;
    district: number;
    upazila: number;
    union: number;
    village: number;
  };
  childCountsById: Map<string, number>;
  hoveredId: string | null;
  isLoadingLayer: boolean;
  onHoverId: (id: string | null) => void;
  onSelectFeature: (feature: AdminFeature) => void;
  onSelectVillage: (village: VillagePoint) => void;
  onNavigateLevel: (level: AdminLevel) => void;
  onReset: () => void;
  onJumpToHighlight: (highlight: GeoHighlight) => void;
  onSurpriseMe: () => void;
  resolveParentNames: (v: VillagePoint) => {
    divisionName: string;
    districtName: string;
    upazilaName: string;
  };
}

const MAX_RENDERED_ITEMS = 150;

const TIER_LABELS: Record<AdminTier, { label: string; plural: string }> = {
  division: { label: 'Division · বিভাগ', plural: 'Divisions' },
  district: { label: 'District · জেলা', plural: 'Districts' },
  upazila: { label: 'Upazila · উপজেলা', plural: 'Upazilas' },
  union: { label: 'Union · ইউনিয়ন', plural: 'Unions' },
  village: { label: 'Village · গ্রাম', plural: 'Villages' },
};

export const SideInfoPanel: React.FC<SideInfoPanelProps> = ({
  activeTier,
  isScoped,
  selectedDivision,
  selectedDistrict,
  selectedUpazila,
  selectedUnion,
  selectedVillage,
  polygonItems,
  villageItems,
  totalCounts,
  childCountsById,
  hoveredId,
  isLoadingLayer,
  onHoverId,
  onSelectFeature,
  onSelectVillage,
  onNavigateLevel,
  onReset,
  onJumpToHighlight,
  onSurpriseMe,
  resolveParentNames,
}) => {
  const [query, setQuery] = useState('');
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const scopeKey = `${activeTier}:${selectedDivision?.properties.id ?? ''}:${selectedDistrict?.properties.id ?? ''}:${selectedUpazila?.properties.id ?? ''}:${selectedUnion?.properties.id ?? ''}`;
  const [lastScopeKey, setLastScopeKey] = useState(scopeKey);
  if (scopeKey !== lastScopeKey) {
    setLastScopeKey(scopeKey);
    if (query) setQuery('');
  }

  const scopeParent =
    selectedUnion ?? selectedUpazila ?? selectedDistrict ?? selectedDivision ?? null;

  const parentLevelForBack: AdminLevel | null = selectedVillage
    ? selectedUnion
      ? 'union'
      : selectedUpazila
        ? 'upazila'
        : 'national'
    : selectedUnion
      ? 'upazila'
      : selectedUpazila
        ? 'district'
        : selectedDistrict
          ? 'division'
          : selectedDivision
            ? 'national'
            : null;

  const summary = useMemo(() => {
    if (selectedVillage) {
      return {
        title: selectedVillage.name,
        subtitle: selectedVillage.bnName || 'Village / Settlement',
        areaSqKm: null as number | null,
        population: null as number | null,
        countBadge: 'Village',
      };
    }

    if (!scopeParent) {
      return {
        title: 'Bangladesh',
        subtitle: 'গণপ্রজাতন্ত্রী বাংলাদেশ',
        areaSqKm: 145962,
        population: 165158616,
        countBadge: `${
          activeTier === 'village'
            ? villageItems.length.toLocaleString('en-US')
            : polygonItems.length.toLocaleString('en-US')
        } ${TIER_LABELS[activeTier].plural}`,
      };
    }

    const p = scopeParent.properties;
    const itemCount =
      activeTier === 'village' ? villageItems.length : polygonItems.length;

    return {
      title: p.name,
      subtitle: p.bnName || (p.level === 'union' ? 'Union / Pourashava' : ''),
      areaSqKm: p.areaSqKm,
      population: p.population,
      countBadge: pluralize(
        itemCount,
        activeTier === 'village'
          ? 'Village'
          : activeTier === 'union'
            ? 'Union'
            : activeTier === 'upazila'
              ? 'Upazila'
              : 'District'
      ),
    };
  }, [selectedVillage, scopeParent, activeTier, polygonItems.length, villageItems.length]);

  const popDisplay = formatPopulation(summary.population);
  const densityValue =
    summary.population && summary.areaSqKm && summary.areaSqKm > 0
      ? Math.round(summary.population / summary.areaSqKm).toLocaleString('en-US')
      : null;

  const tierText = selectedVillage
    ? TIER_LABELS.village.label
    : scopeParent
      ? TIER_LABELS[scopeParent.properties.level].label
      : `Atlas · ${TIER_LABELS[activeTier].plural}`;

  const filteredPolygons = useMemo(() => {
    if (activeTier === 'village') return [];
    const q = query.trim().toLowerCase();
    if (!q) return polygonItems;
    return polygonItems.filter(
      (f) =>
        f.properties.name.toLowerCase().includes(q) ||
        f.properties.bnName.includes(q)
    );
  }, [activeTier, polygonItems, query]);

  const filteredVillages = useMemo(() => {
    if (activeTier !== 'village') return [];
    const q = query.trim().toLowerCase();
    if (!q) return villageItems;
    return villageItems.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.bnName.includes(q) ||
        v.unionName.toLowerCase().includes(q)
    );
  }, [activeTier, villageItems, query]);

  const maxPolygonArea = useMemo(() => {
    let max = 0;
    for (const f of filteredPolygons) {
      if ((f.properties.areaSqKm ?? 0) > max) max = f.properties.areaSqKm ?? 0;
    }
    return max;
  }, [filteredPolygons]);

  const totalMatchingCount =
    activeTier === 'village' ? filteredVillages.length : filteredPolygons.length;
  const isTruncated = totalMatchingCount > MAX_RENDERED_ITEMS;
  const visiblePolygons = isTruncated
    ? filteredPolygons.slice(0, MAX_RENDERED_ITEMS)
    : filteredPolygons;
  const visibleVillages = isTruncated
    ? filteredVillages.slice(0, MAX_RENDERED_ITEMS)
    : filteredVillages;

  const villageParents = selectedVillage ? resolveParentNames(selectedVillage) : null;

  return (
    <aside
      className={`fixed inset-x-0 bottom-0 z-[600] flex flex-col border-t border-slate-200 bg-white shadow-2xl transition-all duration-300 md:static md:inset-auto md:z-20 md:h-full md:w-[360px] md:shrink-0 md:border-l md:border-t-0 md:shadow-none lg:w-[390px] ${
        mobileExpanded
          ? 'h-[72vh] rounded-t-2xl'
          : 'h-[200px] rounded-t-2xl md:h-full md:rounded-none'
      }`}
    >
      {/* Mobile drawer handle */}
      <button
        type="button"
        onClick={() => setMobileExpanded((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-center py-2 text-slate-400 md:hidden"
        aria-label={mobileExpanded ? 'Collapse details drawer' : 'Expand details drawer'}
      >
        <span className="h-1 w-9 rounded-full bg-slate-300" />
      </button>

      {/* Editorial Header */}
      <div className="border-b border-slate-200/80 px-5 pb-4 pt-1 md:pt-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {tierText}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {parentLevelForBack && (
              <button
                type="button"
                onClick={() => onNavigateLevel(parentLevelForBack)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSurpriseMe}
              title="Fly to a random region in Bangladesh"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
            >
              <Shuffle className="h-3 w-3" />
              <span className="hidden sm:inline">Explore</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileExpanded((prev) => !prev)}
              className="inline-flex cursor-pointer items-center rounded-lg p-1 text-slate-400 hover:bg-slate-100 md:hidden"
              aria-label="Toggle drawer height"
            >
              {mobileExpanded ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight text-slate-900">
              {summary.title}
            </h1>
            {summary.subtitle && (
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {summary.subtitle}
              </p>
            )}
          </div>
          <span className="font-mono-num shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {summary.countBadge}
          </span>
        </div>

        {/* Clean 3-column Cartographic Metrics */}
        <div className="mt-4 grid grid-cols-3 divide-x divide-slate-200/80 rounded-xl border border-slate-200/80 bg-slate-50/70 py-2.5">
          <div className="px-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Area
            </div>
            <div className="font-mono-num mt-0.5 truncate text-xs font-semibold text-slate-800">
              {formatArea(summary.areaSqKm)}
            </div>
          </div>

          <div className="px-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Population
            </div>
            <div className="font-mono-num mt-0.5 truncate text-xs font-semibold text-slate-800">
              {popDisplay.isPlaceholder ? 'N/A' : popDisplay.value}
            </div>
          </div>

          <div className="px-3">
            <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Density
            </div>
            <div className="font-mono-num mt-0.5 truncate text-xs font-semibold text-slate-800">
              {densityValue ? `${densityValue}/km²` : '—'}
            </div>
          </div>
        </div>

        {/* Geographic Extremes Quick-Jump Strip (when unscoped on National view) */}
        {!isScoped && !selectedVillage && (
          <div className="mt-3.5 hidden md:block">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <Compass className="h-3 w-3 text-emerald-600" />
              <span>Geographic Extremes</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {BANGLADESH_HIGHLIGHTS.map((h) => (
                <button
                  key={h.label}
                  type="button"
                  onClick={() => onJumpToHighlight(h)}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50/50"
                >
                  <span className="truncate text-xs font-medium text-slate-800">
                    {h.label}
                  </span>
                  <span className="shrink-0 text-[10px] text-slate-400">
                    {h.tag}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Selected Village Summary Card */}
      {selectedVillage && villageParents && (
        <div className="border-b border-slate-200/80 px-5 py-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                Settlement Record
              </span>
              <span className="font-mono-num text-[10px] text-slate-400">
                {selectedVillage.id}
              </span>
            </div>

            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Union / Ward</dt>
                <dd className="font-medium text-slate-900">
                  {selectedVillage.unionName || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Upazila</dt>
                <dd className="font-medium text-slate-800">
                  {villageParents.upazilaName || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">District</dt>
                <dd className="font-medium text-slate-800">
                  {villageParents.districtName || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Division</dt>
                <dd className="font-medium text-slate-800">
                  {villageParents.divisionName || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-emerald-200/60 pt-1.5">
                <dt className="text-slate-500">Coordinates</dt>
                <dd className="font-mono-num text-[11px] text-slate-700">
                  {selectedVillage.lat.toFixed(4)}°N, {selectedVillage.lng.toFixed(4)}°E
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Sub-region List */}
      <div className="flex min-h-0 flex-1 flex-col px-5 pt-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {isScoped && scopeParent
              ? `${TIER_LABELS[activeTier].plural} in ${scopeParent.properties.name}`
              : `All ${TIER_LABELS[activeTier].plural} (${totalCounts[activeTier].toLocaleString('en-US')})`}
          </span>
        </div>

        {(activeTier === 'village' ? villageItems.length : polygonItems.length) > 6 && (
          <div className="relative mb-2.5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Filter ${TIER_LABELS[activeTier].plural.toLowerCase()}...`}
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-600"
                aria-label="Clear filter"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {isTruncated && (
          <p className="mb-2 text-[11px] text-slate-400">
            Showing {MAX_RENDERED_ITEMS} of {totalMatchingCount.toLocaleString('en-US')} — search or click on the map.
          </p>
        )}

        <div className="bd-scroll min-h-0 flex-1 space-y-1 overflow-y-auto pb-4 pr-1">
          {isLoadingLayer ? (
            <div className="space-y-2 py-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-11 animate-pulse rounded-lg bg-slate-100"
                />
              ))}
            </div>
          ) : totalMatchingCount === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
              No matching {TIER_LABELS[activeTier].plural.toLowerCase()} found.
            </div>
          ) : activeTier === 'village' ? (
            visibleVillages.map((v) => {
              const isSelected = selectedVillage?.id === v.id;
              const isHovered = hoveredId === v.id;

              return (
                <button
                  key={v.id}
                  type="button"
                  onMouseEnter={() => onHoverId(v.id)}
                  onMouseLeave={() => onHoverId(null)}
                  onClick={() => {
                    onSelectVillage(v);
                    if (window.innerWidth < 768) setMobileExpanded(false);
                  }}
                  className={`group flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? 'border-emerald-300 bg-emerald-50 text-slate-900'
                      : isHovered
                        ? 'border-slate-300 bg-slate-50 text-slate-900'
                        : 'border-transparent hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span className="truncate text-sm font-medium">{v.name}</span>
                    </div>
                    <div className="mt-0.5 truncate pl-5 text-[11px] text-slate-400">
                      {v.bnName ? `${v.bnName} · ` : ''}
                      {v.unionName || 'Settlement'}
                    </div>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-emerald-600" />
                </button>
              );
            })
          ) : (
            visiblePolygons.map((feat) => {
              const p = feat.properties;
              const isHovered = hoveredId === p.id;
              const childCount = childCountsById.get(p.id);
              const areaPct =
                maxPolygonArea > 0 && p.areaSqKm
                  ? Math.max(4, Math.round((p.areaSqKm / maxPolygonArea) * 100))
                  : 0;

              return (
                <button
                  key={p.id}
                  type="button"
                  onMouseEnter={() => onHoverId(p.id)}
                  onMouseLeave={() => onHoverId(null)}
                  onClick={() => {
                    onSelectFeature(feat);
                    if (window.innerWidth < 768) setMobileExpanded(false);
                  }}
                  className={`group relative flex w-full cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-lg border px-3 py-2 text-left transition-colors ${
                    isHovered
                      ? 'border-emerald-300 bg-emerald-50/60 text-slate-900'
                      : 'border-transparent hover:border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{p.name}</span>
                      {p.isCityCorporation && (
                        <Building2
                          className="h-3 w-3 shrink-0 text-emerald-600"
                          aria-label="City Corporation"
                        />
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                      {p.bnName && <span className="truncate">{p.bnName}</span>}
                      {p.bnName && <span>·</span>}
                      <span className="font-mono-num">{formatArea(p.areaSqKm)}</span>
                    </div>
                    {areaPct > 0 && (
                      <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500/45 transition-all"
                          style={{ width: `${areaPct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {typeof childCount === 'number' && (
                      <span className="font-mono-num rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {childCount}
                      </span>
                    )}
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-600" />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Footer Reset Action */}
      {isScoped && (
        <div className="hidden border-t border-slate-200/80 px-5 py-3 md:block">
          <button
            type="button"
            onClick={onReset}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
            <span>Reset to National View</span>
          </button>
        </div>
      )}
    </aside>
  );
};
