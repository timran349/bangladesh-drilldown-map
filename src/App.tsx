import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { BangladeshMap } from './components/BangladeshMap';
import { BreadcrumbBar } from './components/BreadcrumbBar';
import { LayerTabBar } from './components/LayerTabBar';
import { SideInfoPanel, type GeoHighlight } from './components/SideInfoPanel';
import { loadAdminLayer, loadVillages } from './services/geoDataLoader';
import type {
  AdminFeature,
  AdminFeatureCollection,
  AdminLevel,
  AdminTier,
  BreadcrumbItem,
  VillagePoint,
} from './types/geo';

export function App() {
  const [divisions, setDivisions] = useState<AdminFeatureCollection | null>(null);
  const [districts, setDistricts] = useState<AdminFeatureCollection | null>(null);
  const [upazilas, setUpazilas] = useState<AdminFeatureCollection | null>(null);
  const [unions, setUnions] = useState<AdminFeatureCollection | null>(null);
  const [villages, setVillages] = useState<VillagePoint[] | null>(null);

  const [activeTier, setActiveTier] = useState<AdminTier>('division');
  const [selectedDivisionId, setSelectedDivisionId] = useState<string | null>(null);
  const [selectedDistrictId, setSelectedDistrictId] = useState<string | null>(null);
  const [selectedUpazilaId, setSelectedUpazilaId] = useState<string | null>(null);
  const [selectedUnionId, setSelectedUnionId] = useState<string | null>(null);
  const [selectedVillage, setSelectedVillage] = useState<VillagePoint | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingTier, setLoadingTier] = useState<AdminTier | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ensureTierLoaded = useCallback(
    async (tier: AdminTier) => {
      if (tier === 'division' && divisions) return divisions;
      if (tier === 'district' && districts) return districts;
      if (tier === 'upazila' && upazilas) return upazilas;
      if (tier === 'union' && unions) return unions;
      if (tier === 'village' && villages) return null;

      setLoadingTier(tier);
      try {
        if (tier === 'village') {
          const [, , vPoints] = await Promise.all([
            districts
              ? Promise.resolve(null)
              : loadAdminLayer('district').then((r) => setDistricts(r.collection)),
            upazilas
              ? Promise.resolve(null)
              : loadAdminLayer('upazila').then((r) => setUpazilas(r.collection)),
            loadVillages(),
          ]);
          setVillages(vPoints);
          return null;
        } else {
          const res = await loadAdminLayer(tier);
          if (tier === 'division') setDivisions(res.collection);
          else if (tier === 'district') setDistricts(res.collection);
          else if (tier === 'upazila') setUpazilas(res.collection);
          else if (tier === 'union') setUnions(res.collection);
          return res.collection;
        }
      } finally {
        setLoadingTier((curr) => (curr === tier ? null : curr));
      }
    },
    [divisions, districts, upazilas, unions, villages]
  );

  const fetchInitialData = useCallback(async () => {
    setError(null);
    setInitialLoading(true);
    try {
      const divRes = await loadAdminLayer('division');
      setDivisions(divRes.collection);
      setInitialLoading(false);

      void Promise.all([
        loadAdminLayer('district').then((r) => setDistricts(r.collection)),
        loadAdminLayer('upazila').then((r) => setUpazilas(r.collection)),
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load Bangladesh administrative boundary data.'
      );
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchInitialData();
  }, [fetchInitialData]);

  const divisionById = useMemo(
    () => new Map((divisions?.features ?? []).map((f) => [f.properties.id, f])),
    [divisions]
  );
  const districtById = useMemo(
    () => new Map((districts?.features ?? []).map((f) => [f.properties.id, f])),
    [districts]
  );
  const upazilaById = useMemo(
    () => new Map((upazilas?.features ?? []).map((f) => [f.properties.id, f])),
    [upazilas]
  );
  const unionById = useMemo(
    () => new Map((unions?.features ?? []).map((f) => [f.properties.id, f])),
    [unions]
  );

  const selectedDivision = selectedDivisionId
    ? divisionById.get(selectedDivisionId) ?? null
    : null;
  const selectedDistrict = selectedDistrictId
    ? districtById.get(selectedDistrictId) ?? null
    : null;
  const selectedUpazila = selectedUpazilaId
    ? upazilaById.get(selectedUpazilaId) ?? null
    : null;
  const selectedUnion = selectedUnionId
    ? unionById.get(selectedUnionId) ?? null
    : null;

  const isScoped = Boolean(
    selectedDivisionId ||
      selectedDistrictId ||
      selectedUpazilaId ||
      selectedUnionId ||
      selectedVillage
  );

  const childCountsById = useMemo(() => {
    const counts = new Map<string, number>();
    if (districts) {
      for (const d of districts.features) {
        const parent = d.properties.parentPcode;
        counts.set(parent, (counts.get(parent) ?? 0) + 1);
      }
    }
    if (upazilas) {
      for (const u of upazilas.features) {
        const parent = u.properties.parentPcode;
        counts.set(parent, (counts.get(parent) ?? 0) + 1);
      }
    }
    if (unions) {
      for (const un of unions.features) {
        const parent = un.properties.parentPcode;
        if (parent) counts.set(parent, (counts.get(parent) ?? 0) + 1);
      }
    }
    if (villages) {
      for (const v of villages) {
        if (v.unionId) {
          counts.set(v.unionId, (counts.get(v.unionId) ?? 0) + 1);
        }
      }
    }
    return counts;
  }, [districts, upazilas, unions, villages]);

  const interactiveFeatures = useMemo<AdminFeature[]>(() => {
    if (activeTier === 'division') {
      return divisions?.features ?? [];
    }
    if (activeTier === 'district') {
      const list = districts?.features ?? [];
      return selectedDivisionId
        ? list.filter((d) => d.properties.parentPcode === selectedDivisionId)
        : list;
    }
    if (activeTier === 'upazila') {
      const list = upazilas?.features ?? [];
      if (selectedDistrictId) {
        return list.filter((u) => u.properties.parentPcode === selectedDistrictId);
      }
      if (selectedDivisionId) {
        return list.filter((u) => u.properties.divisionPcode === selectedDivisionId);
      }
      return list;
    }
    if (activeTier === 'union') {
      const list = unions?.features ?? [];
      if (selectedUpazilaId) {
        return list.filter((un) => un.properties.parentPcode === selectedUpazilaId);
      }
      if (selectedDistrictId) {
        return list.filter((un) => un.properties.districtPcode === selectedDistrictId);
      }
      if (selectedDivisionId) {
        return list.filter((un) => un.properties.divisionPcode === selectedDivisionId);
      }
      return list;
    }
    return [];
  }, [
    activeTier,
    divisions,
    districts,
    upazilas,
    unions,
    selectedDivisionId,
    selectedDistrictId,
    selectedUpazilaId,
  ]);

  const visibleVillages = useMemo<VillagePoint[]>(() => {
    if (activeTier !== 'village' || !villages) return [];
    if (selectedUnionId) {
      return villages.filter((v) => v.unionId === selectedUnionId);
    }
    if (selectedUpazilaId) {
      return villages.filter((v) => v.upazilaPcode === selectedUpazilaId);
    }
    if (selectedDistrictId) {
      return villages.filter((v) => v.districtPcode === selectedDistrictId);
    }
    if (selectedDivisionId) {
      return villages.filter((v) => v.divisionPcode === selectedDivisionId);
    }
    return villages;
  }, [
    activeTier,
    villages,
    selectedUnionId,
    selectedUpazilaId,
    selectedDistrictId,
    selectedDivisionId,
  ]);

  const contextFeatures = useMemo<AdminFeature[]>(() => {
    if (!divisions) return [];
    if (activeTier === 'village' && !isScoped) {
      return districts?.features ?? divisions.features;
    }
    if (!isScoped) return [];

    if (selectedUnionId && upazilas && selectedUpazilaId) {
      return upazilas.features.filter(
        (u) => u.properties.id !== selectedUpazilaId
      );
    }
    if (selectedUpazilaId && districts && selectedDistrictId) {
      return districts.features.filter(
        (d) => d.properties.id !== selectedDistrictId
      );
    }
    if (selectedDistrictId && districts && selectedDivisionId) {
      const otherDivs = divisions.features.filter(
        (d) => d.properties.id !== selectedDivisionId
      );
      const siblingDists = districts.features.filter(
        (d) =>
          d.properties.parentPcode === selectedDivisionId &&
          d.properties.id !== selectedDistrictId
      );
      return [...otherDivs, ...siblingDists];
    }
    if (selectedDivisionId) {
      return divisions.features.filter(
        (d) => d.properties.id !== selectedDivisionId
      );
    }
    return [];
  }, [
    divisions,
    districts,
    upazilas,
    activeTier,
    isScoped,
    selectedDivisionId,
    selectedDistrictId,
    selectedUpazilaId,
    selectedUnionId,
  ]);

  const activeParentFeature = useMemo(() => {
    if (selectedUnion) return selectedUnion;
    if (selectedUpazila) return selectedUpazila;
    if (selectedDistrict) return selectedDistrict;
    if (selectedDivision) return selectedDivision;
    return null;
  }, [selectedUnion, selectedUpazila, selectedDistrict, selectedDivision]);

  const breadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    const items: BreadcrumbItem[] = [
      { level: 'national', id: 'BD', label: 'Bangladesh' },
    ];
    if (selectedDivision) {
      items.push({
        level: 'division',
        id: selectedDivision.properties.id,
        label: selectedDivision.properties.name,
      });
    }
    if (selectedDistrict) {
      items.push({
        level: 'district',
        id: selectedDistrict.properties.id,
        label: selectedDistrict.properties.name,
      });
    }
    if (selectedUpazila) {
      items.push({
        level: 'upazila',
        id: selectedUpazila.properties.id,
        label: selectedUpazila.properties.name,
      });
    }
    if (selectedUnion) {
      items.push({
        level: 'union',
        id: selectedUnion.properties.id,
        label: selectedUnion.properties.name,
      });
    }
    if (selectedVillage) {
      items.push({
        level: 'village',
        id: selectedVillage.id,
        label: selectedVillage.name,
      });
    }
    return items;
  }, [
    selectedDivision,
    selectedDistrict,
    selectedUpazila,
    selectedUnion,
    selectedVillage,
  ]);

  const handleSelectTabTier = useCallback(
    async (tier: AdminTier) => {
      setHoveredId(null);
      setSelectedDivisionId(null);
      setSelectedDistrictId(null);
      setSelectedUpazilaId(null);
      setSelectedUnionId(null);
      setSelectedVillage(null);
      setActiveTier(tier);
      await ensureTierLoaded(tier);
    },
    [ensureTierLoaded]
  );

  const handleReset = useCallback(() => {
    setHoveredId(null);
    setSelectedDivisionId(null);
    setSelectedDistrictId(null);
    setSelectedUpazilaId(null);
    setSelectedUnionId(null);
    setSelectedVillage(null);
    setActiveTier('division');
  }, []);

  const handleNavigateLevel = useCallback((targetLevel: AdminLevel) => {
    setHoveredId(null);
    if (targetLevel === 'national') {
      setSelectedDivisionId(null);
      setSelectedDistrictId(null);
      setSelectedUpazilaId(null);
      setSelectedUnionId(null);
      setSelectedVillage(null);
      setActiveTier('division');
    } else if (targetLevel === 'division') {
      setSelectedDistrictId(null);
      setSelectedUpazilaId(null);
      setSelectedUnionId(null);
      setSelectedVillage(null);
      setActiveTier('district');
    } else if (targetLevel === 'district') {
      setSelectedUpazilaId(null);
      setSelectedUnionId(null);
      setSelectedVillage(null);
      setActiveTier('upazila');
    } else if (targetLevel === 'upazila') {
      setSelectedUnionId(null);
      setSelectedVillage(null);
      setActiveTier('union');
    } else if (targetLevel === 'union') {
      setSelectedVillage(null);
      setActiveTier('village');
    }
  }, []);

  const handleSelectFeature = useCallback(
    async (feat: AdminFeature) => {
      const p = feat.properties;
      setHoveredId(null);
      setSelectedVillage(null);

      if (p.level === 'division') {
        await ensureTierLoaded('district');
        setSelectedDivisionId(p.id);
        setSelectedDistrictId(null);
        setSelectedUpazilaId(null);
        setSelectedUnionId(null);
        setActiveTier('district');
      } else if (p.level === 'district') {
        await ensureTierLoaded('upazila');
        setSelectedDivisionId(p.divisionPcode || p.parentPcode);
        setSelectedDistrictId(p.id);
        setSelectedUpazilaId(null);
        setSelectedUnionId(null);
        setActiveTier('upazila');
      } else if (p.level === 'upazila') {
        await ensureTierLoaded('union');
        const dist = districtById.get(p.parentPcode);
        setSelectedDivisionId(
          p.divisionPcode || dist?.properties.divisionPcode || null
        );
        setSelectedDistrictId(p.districtPcode || p.parentPcode);
        setSelectedUpazilaId(p.id);
        setSelectedUnionId(null);
        setActiveTier('union');
      } else if (p.level === 'union') {
        await ensureTierLoaded('village');
        setSelectedDivisionId(p.divisionPcode || null);
        setSelectedDistrictId(p.districtPcode || null);
        setSelectedUpazilaId(p.upazilaPcode || p.parentPcode || null);
        setSelectedUnionId(p.id);
        setActiveTier('village');
      }
    },
    [ensureTierLoaded, districtById]
  );

  const handleSelectVillage = useCallback((village: VillagePoint) => {
    setHoveredId(null);
    setSelectedVillage(village);
  }, []);

  const handleJumpToHighlight = useCallback(
    async (h: GeoHighlight) => {
      const col = await ensureTierLoaded(h.targetTier);
      const pool =
        h.targetTier === 'district'
          ? col?.features ?? districts?.features ?? []
          : h.targetTier === 'upazila'
            ? col?.features ?? upazilas?.features ?? []
            : [];
      const match = pool.find(
        (f) => f.properties.name.toLowerCase() === h.targetName.toLowerCase()
      );
      if (match) {
        await handleSelectFeature(match);
      }
    },
    [ensureTierLoaded, districts, upazilas, handleSelectFeature]
  );

  const handleSurpriseMe = useCallback(async () => {
    const col = upazilas ?? (await ensureTierLoaded('upazila'));
    const pool = col?.features ?? upazilas?.features ?? [];
    if (pool.length === 0) return;
    const randomFeat = pool[Math.floor(Math.random() * pool.length)];
    await handleSelectFeature(randomFeat);
  }, [upazilas, ensureTierLoaded, handleSelectFeature]);

  const resolveParentNames = useCallback(
    (v: VillagePoint) => ({
      divisionName: divisionById.get(v.divisionPcode)?.properties.name ?? '',
      districtName: districtById.get(v.districtPcode)?.properties.name ?? '',
      upazilaName: upazilaById.get(v.upazilaPcode)?.properties.name ?? '',
    }),
    [divisionById, districtById, upazilaById]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedVillage) setSelectedVillage(null);
      else if (selectedUnionId) handleNavigateLevel('upazila');
      else if (selectedUpazilaId) handleNavigateLevel('district');
      else if (selectedDistrictId) handleNavigateLevel('division');
      else if (selectedDivisionId) handleNavigateLevel('national');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedVillage,
    selectedUnionId,
    selectedUpazilaId,
    selectedDistrictId,
    selectedDivisionId,
    handleNavigateLevel,
  ]);

  const tabCounts = useMemo(
    () => ({
      division: divisions?.features.length ?? 8,
      district: districts?.features.length ?? 64,
      upazila:
        upazilas?.features.filter((f) => !f.properties.isCityCorporation).length ??
        495,
      union: unions?.features.length ?? 5160,
      village: villages?.length ?? 52949,
    }),
    [divisions, districts, upazilas, unions, villages]
  );

  const fitTriggerKey = `${activeTier}:${selectedDivisionId ?? ''}:${selectedDistrictId ?? ''}:${selectedUpazilaId ?? ''}:${selectedUnionId ?? ''}`;

  if (initialLoading) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#EAEFF2] text-slate-600">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        <p className="text-sm font-medium">Loading Bangladesh atlas...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#EAEFF2] p-6">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            Could not load boundary data
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">{error}</p>
          <button
            type="button"
            onClick={() => void fetchInitialData()}
            className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#EAEFF2] md:flex-row">
      {/* Main Interactive Vector Map Viewport */}
      <main className="relative min-h-0 flex-1">
        {/* Top Floating Bar: Layer Tabs + Breadcrumb */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex flex-col items-start gap-2 p-3.5 pr-16 sm:p-4 sm:pr-20">
          <LayerTabBar
            activeTier={activeTier}
            onSelectTier={(tier) => void handleSelectTabTier(tier)}
            loadingTier={loadingTier}
            counts={tabCounts}
          />
          <BreadcrumbBar
            items={breadcrumbs}
            hasSelection={isScoped}
            onSelectLevel={handleNavigateLevel}
            onReset={handleReset}
          />
        </div>

        <BangladeshMap
          activeTier={activeTier}
          isScoped={isScoped}
          allDivisions={divisions?.features ?? []}
          contextFeatures={contextFeatures}
          interactiveFeatures={interactiveFeatures}
          activeParentFeature={activeParentFeature}
          villages={visibleVillages}
          selectedVillage={selectedVillage}
          hoveredId={hoveredId}
          onHoverFeature={setHoveredId}
          onSelectFeature={(feat) => void handleSelectFeature(feat)}
          onHoverVillage={(v) => setHoveredId(v?.id ?? null)}
          onSelectVillage={handleSelectVillage}
          childCountsById={childCountsById}
          fitTriggerKey={fitTriggerKey}
        />
      </main>

      {/* Right Inspector Panel */}
      <SideInfoPanel
        activeTier={activeTier}
        isScoped={isScoped}
        selectedDivision={selectedDivision}
        selectedDistrict={selectedDistrict}
        selectedUpazila={selectedUpazila}
        selectedUnion={selectedUnion}
        selectedVillage={selectedVillage}
        polygonItems={interactiveFeatures}
        villageItems={visibleVillages}
        totalCounts={tabCounts}
        childCountsById={childCountsById}
        hoveredId={hoveredId}
        isLoadingLayer={loadingTier === activeTier}
        onHoverId={setHoveredId}
        onSelectFeature={(feat) => void handleSelectFeature(feat)}
        onSelectVillage={handleSelectVillage}
        onNavigateLevel={handleNavigateLevel}
        onReset={handleReset}
        onJumpToHighlight={(h) => void handleJumpToHighlight(h)}
        onSurpriseMe={() => void handleSurpriseMe()}
        resolveParentNames={resolveParentNames}
      />
    </div>
  );
}

export default App;
