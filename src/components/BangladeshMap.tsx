import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Grid, Layers, Maximize2, Minus, Plus } from 'lucide-react';
import type { AdminFeature, AdminTier, VillagePoint } from '../types/geo';
import {
  buildQuantileBreaks,
  getChoroplethFill,
  getFeatureMetric,
  getRampColors,
  type MapLens,
} from '../utils/choropleth';
import { CompassRose } from './CompassRose';
import { GraticuleLayer } from './GraticuleLayer';
import { SmoothWheelZoom } from './SmoothWheelZoom';
import { VillageCanvasLayer } from './VillageCanvasLayer';

interface BangladeshMapProps {
  activeTier: AdminTier;
  isScoped: boolean;
  allDivisions: AdminFeature[];
  contextFeatures: AdminFeature[];
  interactiveFeatures: AdminFeature[];
  activeParentFeature: AdminFeature | null;
  villages: VillagePoint[];
  selectedVillage: VillagePoint | null;
  hoveredId: string | null;
  onHoverFeature: (id: string | null) => void;
  onSelectFeature: (feature: AdminFeature) => void;
  onHoverVillage: (village: VillagePoint | null) => void;
  onSelectVillage: (village: VillagePoint) => void;
  childCountsById: Map<string, number>;
  fitTriggerKey: string;
}

const NICE_SCALE_METERS = [
  1000, 2000, 5000, 10000, 20000, 25000, 50000, 100000, 200000, 500000,
];

function computeScaleBar(map: L.Map): { label: string; widthPx: number } {
  const center = map.getCenter();
  const y = map.getSize().y / 2;
  const p1 = map.containerPointToLatLng([0, y]);
  const p2 = map.containerPointToLatLng([100, y]);
  const metersPer100Px = Math.max(1, p1.distanceTo(p2));
  const metersPerPx = metersPer100Px / 100;
  const targetMeters = metersPerPx * 96;

  let chosen = NICE_SCALE_METERS[0];
  for (const m of NICE_SCALE_METERS) {
    if (m <= targetMeters * 1.25) chosen = m;
  }
  const widthPx = Math.max(36, Math.min(130, Math.round(chosen / metersPerPx)));
  const label = chosen >= 1000 ? `${chosen / 1000} km` : `${chosen} m`;
  void center;
  return { label, widthPx };
}

function getStrokeWeight(tier: AdminTier, isScoped: boolean, zoom: number): number {
  const zoomBoost = Math.max(0, (zoom - 7) * 0.06);
  if (!isScoped) {
    if (tier === 'union') return Math.min(0.85, 0.42 + zoomBoost * 0.5);
    if (tier === 'upazila') return Math.min(1.15, 0.65 + zoomBoost * 0.6);
    if (tier === 'district') return Math.min(1.4, 0.9 + zoomBoost * 0.6);
    return Math.min(1.6, 1.15 + zoomBoost * 0.5);
  }
  return Math.min(1.5, 1.05 + zoomBoost * 0.5);
}

export const BangladeshMap: React.FC<BangladeshMapProps> = ({
  activeTier,
  isScoped,
  allDivisions,
  contextFeatures,
  interactiveFeatures,
  activeParentFeature,
  villages,
  selectedVillage,
  hoveredId,
  onHoverFeature,
  onSelectFeature,
  onHoverVillage,
  onSelectVillage,
  childCountsById,
  fitTriggerKey,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const svgRendererRef = useRef<L.SVG | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const smoothZoomRef = useRef<SmoothWheelZoom | null>(null);
  const graticuleRef = useRef<GraticuleLayer | null>(null);

  const contextGroupRef = useRef<L.LayerGroup | null>(null);
  const parentGroupRef = useRef<L.LayerGroup | null>(null);
  const interactiveGroupRef = useRef<L.LayerGroup | null>(null);
  const villageLayerRef = useRef<VillageCanvasLayer | null>(null);

  const layerByIdRef = useRef<Map<string, L.Path>>(new Map());
  const featureByIdRef = useRef<Map<string, AdminFeature>>(new Map());
  const lastFitKeyRef = useRef<string>('');
  const currentBoundsRef = useRef<L.LatLngBounds | null>(null);
  const lastVillageIdRef = useRef<string | null>(null);

  const [lens, setLens] = useState<MapLens>('atlas');
  const [showGraticule, setShowGraticule] = useState(true);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [zoomReadout, setZoomReadout] = useState<number>(7);
  const [scaleBar, setScaleBar] = useState<{ label: string; widthPx: number }>({
    label: '50 km',
    widthPx: 76,
  });

  const onHoverRef = useRef(onHoverFeature);
  const onSelectRef = useRef(onSelectFeature);
  const onHoverVillageRef = useRef(onHoverVillage);
  const onSelectVillageRef = useRef(onSelectVillage);
  const activeTierRef = useRef(activeTier);
  const isScopedRef = useRef(isScoped);
  const lensRef = useRef(lens);

  onHoverRef.current = onHoverFeature;
  onSelectRef.current = onSelectFeature;
  onHoverVillageRef.current = onHoverVillage;
  onSelectVillageRef.current = onSelectVillage;
  activeTierRef.current = activeTier;
  isScopedRef.current = isScoped;
  lensRef.current = lens;

  const choroplethBreaks = useMemo(
    () => buildQuantileBreaks(interactiveFeatures, lens),
    [interactiveFeatures, lens]
  );
  const breaksRef = useRef(choroplethBreaks);
  breaksRef.current = choroplethBreaks;

  const getFitPadding = (): L.FitBoundsOptions => {
    const isMobile = window.innerWidth < 768;
    return isMobile
      ? {
          paddingTopLeft: [16, 114],
          paddingBottomRight: [16, 220],
          animate: true,
          duration: 0.72,
          easeLinearity: 0.25,
        }
      : {
          paddingTopLeft: [36, 108],
          paddingBottomRight: [36, 48],
          animate: true,
          duration: 0.72,
          easeLinearity: 0.25,
        };
  };

  // Initialize Leaflet map once with continuous smooth wheel zoom
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [23.72, 90.35],
      zoom: 7.1,
      minZoom: 6.2,
      maxZoom: 16,
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0,
      zoomDelta: 0.6,
      wheelDebounceTime: 20,
      zoomAnimation: true,
      fadeAnimation: true,
    });

    const smoothZoom = new SmoothWheelZoom(map);
    smoothZoom.enable();
    smoothZoomRef.current = smoothZoom;

    svgRendererRef.current = L.svg({ padding: 0.65 });
    canvasRendererRef.current = L.canvas({ padding: 0.5, tolerance: 3 });

    const contextPane = map.createPane('contextPane');
    contextPane.style.zIndex = '410';
    const parentPane = map.createPane('parentPane');
    parentPane.style.zIndex = '418';
    parentPane.style.pointerEvents = 'none';
    const interactivePane = map.createPane('interactivePane');
    interactivePane.style.zIndex = '430';

    contextGroupRef.current = L.layerGroup().addTo(map);
    parentGroupRef.current = L.layerGroup().addTo(map);
    interactiveGroupRef.current = L.layerGroup().addTo(map);

    const graticule = new GraticuleLayer();
    graticule.addTo(map);
    graticuleRef.current = graticule;

    const updateTelemetry = () => {
      setZoomReadout(map.getZoom());
      setScaleBar(computeScaleBar(map));
    };

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    map.on('mouseout', () => setCursorCoords(null));
    map.on('zoom moveend zoomend', updateTelemetry);
    updateTelemetry();

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      updateTelemetry();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      smoothZoom.disable();
      if (villageLayerRef.current) {
        map.removeLayer(villageLayerRef.current);
        villageLayerRef.current = null;
      }
      if (graticuleRef.current) {
        map.removeLayer(graticuleRef.current);
        graticuleRef.current = null;
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Toggle Graticule visibility
  useEffect(() => {
    const map = mapRef.current;
    const graticule = graticuleRef.current;
    if (!map || !graticule) return;
    if (showGraticule && !map.hasLayer(graticule)) {
      graticule.addTo(map);
    } else if (!showGraticule && map.hasLayer(graticule)) {
      map.removeLayer(graticule);
    }
  }, [showGraticule]);

  const computeBaseStyle = (feat: AdminFeature, zoom: number): L.PathOptions => {
    const tier = activeTierRef.current;
    const scoped = isScopedRef.current;
    const activeLens = lensRef.current;
    const weight = getStrokeWeight(tier, scoped, zoom);
    const fillColor = getChoroplethFill(feat, activeLens, breaksRef.current);

    return {
      color: activeLens === 'atlas' ? '#64748b' : '#475569',
      weight,
      opacity: tier === 'union' && !scoped ? 0.6 : 0.82,
      fillColor,
      fillOpacity: activeLens === 'atlas' ? 0.94 : 0.88,
      lineJoin: 'round',
      lineCap: 'round',
      smoothFactor: 0.15,
    } as L.PolylineOptions;
  };

  // Re-render vector polygon layers
  useEffect(() => {
    const map = mapRef.current;
    const contextGroup = contextGroupRef.current;
    const parentGroup = parentGroupRef.current;
    const interactiveGroup = interactiveGroupRef.current;
    const svgRenderer = svgRendererRef.current;
    const canvasRenderer = canvasRendererRef.current;
    if (
      !map ||
      !contextGroup ||
      !parentGroup ||
      !interactiveGroup ||
      !svgRenderer ||
      !canvasRenderer
    ) {
      return;
    }

    contextGroup.clearLayers();
    parentGroup.clearLayers();
    interactiveGroup.clearLayers();
    layerByIdRef.current.clear();
    featureByIdRef.current.clear();

    const useCanvasForInteractive = activeTier === 'union';
    const currentZoom = map.getZoom();

    // 1. Dimmed outer boundaries (or district underlay when viewing all villages)
    if (contextFeatures.length > 0) {
      L.geoJSON(
        {
          type: 'FeatureCollection',
          features: contextFeatures,
        } as GeoJSON.FeatureCollection,
        {
          pane: 'contextPane',
          interactive: false,
          style: () =>
            ({
              renderer: activeTier === 'village' || activeTier === 'union' ? canvasRenderer : svgRenderer,
              color: activeTier === 'village' && !isScoped ? '#cbd5e1' : '#d6dde4',
              weight: activeTier === 'village' && !isScoped ? 0.75 : 0.8,
              opacity: 0.75,
              fillColor: activeTier === 'village' && !isScoped ? '#faf9f6' : '#f1f4f7',
              fillOpacity: activeTier === 'village' && !isScoped ? 0.94 : 0.72,
              lineJoin: 'round',
              lineCap: 'round',
              smoothFactor: 0.25,
            }) as L.PolylineOptions,
        }
      ).addTo(contextGroup);
    }

    // 2. Soft halo underneath the selected parent boundary (avoids double-line artifacts!)
    if (activeParentFeature && isScoped) {
      L.geoJSON(activeParentFeature as GeoJSON.Feature, {
        pane: 'parentPane',
        interactive: false,
        style: () =>
          ({
            renderer: activeTier === 'village' ? canvasRenderer : svgRenderer,
            color: '#0f766e',
            weight: 6,
            opacity: 0.14,
            fill: activeTier === 'village',
            fillColor: '#faf9f6',
            fillOpacity: activeTier === 'village' ? 0.96 : 0,
            lineJoin: 'round',
            lineCap: 'round',
            smoothFactor: 0.15,
          }) as L.PolylineOptions,
      }).addTo(parentGroup);
    }

    // 3. Interactive polygon layer
    let geoLayer: L.GeoJSON | null = null;
    if (activeTier !== 'village' && interactiveFeatures.length > 0) {
      geoLayer = L.geoJSON(
        {
          type: 'FeatureCollection',
          features: interactiveFeatures,
        } as GeoJSON.FeatureCollection,
        {
          pane: 'interactivePane',
          style: (feat) => {
            const adminFeat = feat as AdminFeature;
            return {
              ...computeBaseStyle(adminFeat, currentZoom),
              renderer: useCanvasForInteractive ? canvasRenderer : svgRenderer,
            };
          },
          onEachFeature: (feat, layer) => {
            const adminFeat = feat as AdminFeature;
            const props = adminFeat.properties;
            const pathLayer = layer as L.Path;
            layerByIdRef.current.set(props.id, pathLayer);
            featureByIdRef.current.set(props.id, adminFeat);

            const subCount = childCountsById.get(props.id);
            const subText =
              props.level === 'division' && typeof subCount === 'number'
                ? `${subCount} Districts`
                : props.level === 'district' && typeof subCount === 'number'
                  ? `${subCount} Upazilas`
                  : props.level === 'upazila'
                    ? typeof subCount === 'number'
                      ? `${subCount} Unions`
                      : props.isCityCorporation
                        ? 'City Corporation'
                        : 'Upazila'
                    : typeof subCount === 'number'
                      ? `${subCount} Villages`
                      : 'Union / Pourashava';

            const metric = getFeatureMetric(adminFeat, lens);
            const metricLine =
              lens === 'density' && metric !== null
                ? `${Math.round(metric).toLocaleString('en-US')} / km²`
                : lens === 'area' && metric !== null
                  ? `${Math.round(metric).toLocaleString('en-US')} km²`
                  : subText;

            const tooltipHtml = `
              <div class="flex flex-col gap-0.5">
                <div class="flex items-center gap-1.5 font-semibold text-white">
                  <span>${props.name}</span>
                  ${props.bnName ? `<span class="text-[11px] font-normal text-slate-300">${props.bnName}</span>` : ''}
                </div>
                <div class="text-[11px] text-emerald-300">${metricLine}</div>
              </div>
            `;

            pathLayer.bindTooltip(tooltipHtml, {
              sticky: true,
              direction: 'top',
              offset: [0, -10],
              opacity: 1,
              className: 'bd-map-tooltip',
            });

            pathLayer.on({
              mouseover: () => onHoverRef.current(props.id),
              mouseout: () => onHoverRef.current(null),
              click: (e) => {
                L.DomEvent.stopPropagation(e);
                onSelectRef.current(adminFeat);
              },
            });
          },
        }
      ).addTo(interactiveGroup);
    }

    // Determine target bounds for fitBounds
    let targetBounds: L.LatLngBounds | null = null;
    if (isScoped && activeParentFeature) {
      const tempParent = L.geoJSON(activeParentFeature as GeoJSON.Feature);
      targetBounds = tempParent.getBounds();
    } else if (geoLayer && geoLayer.getLayers().length > 0 && activeTier !== 'union') {
      targetBounds = geoLayer.getBounds();
    } else if (allDivisions.length > 0) {
      const tempAll = L.geoJSON({
        type: 'FeatureCollection',
        features: allDivisions,
      } as GeoJSON.FeatureCollection);
      targetBounds = tempAll.getBounds();
    }

    if (targetBounds && targetBounds.isValid()) {
      currentBoundsRef.current = targetBounds;
      if (fitTriggerKey !== lastFitKeyRef.current) {
        lastFitKeyRef.current = fitTriggerKey;
        map.flyToBounds(targetBounds, getFitPadding());
      }
    }
  }, [
    activeTier,
    isScoped,
    allDivisions,
    contextFeatures,
    interactiveFeatures,
    activeParentFeature,
    childCountsById,
    fitTriggerKey,
    lens,
  ]);

  // Adjust border weights smoothly after zoom settles so lines stay crisp at any zoom
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const onZoomEnd = () => {
      if (activeTierRef.current === 'village') return;
      const z = map.getZoom();
      layerByIdRef.current.forEach((layer, id) => {
        const feat = featureByIdRef.current.get(id);
        if (!feat) return;
        const base = computeBaseStyle(feat, z);
        layer.setStyle({ weight: base.weight });
      });
    };
    map.on('zoomend', onZoomEnd);
    return () => {
      map.off('zoomend', onZoomEnd);
    };
  }, []);

  // Manage Village Canvas overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (activeTier !== 'village') {
      if (villageLayerRef.current) {
        map.removeLayer(villageLayerRef.current);
        villageLayerRef.current = null;
      }
      return;
    }

    if (!villageLayerRef.current) {
      const layer = new VillageCanvasLayer({
        villages,
        isScoped,
        selectedId: selectedVillage?.id ?? null,
        hoveredId,
        onHover: (v) => onHoverVillageRef.current(v),
        onSelect: (v) => onSelectVillageRef.current(v),
      });
      layer.addTo(map);
      villageLayerRef.current = layer;
    } else {
      villageLayerRef.current.updateData({
        villages,
        isScoped,
        selectedId: selectedVillage?.id ?? null,
        hoveredId,
        onHover: (v) => onHoverVillageRef.current(v),
        onSelect: (v) => onSelectVillageRef.current(v),
      });
    }
  }, [activeTier, villages, isScoped, selectedVillage, hoveredId]);

  // Gently fly to a newly selected village
  useEffect(() => {
    const map = mapRef.current;
    if (!map || activeTier !== 'village') {
      lastVillageIdRef.current = null;
      return;
    }
    if (selectedVillage && selectedVillage.id !== lastVillageIdRef.current) {
      lastVillageIdRef.current = selectedVillage.id;
      const targetZoom = Math.max(map.getZoom(), 12.6);
      map.flyTo([selectedVillage.lat, selectedVillage.lng], targetZoom, {
        duration: 0.6,
        easeLinearity: 0.25,
      });
    } else if (!selectedVillage) {
      lastVillageIdRef.current = null;
    }
  }, [activeTier, selectedVillage]);

  // Synchronize polygon hover highlight
  useEffect(() => {
    if (activeTier === 'village') return;
    const map = mapRef.current;
    const z = map?.getZoom() ?? 7;

    layerByIdRef.current.forEach((layer, id) => {
      const feat = featureByIdRef.current.get(id);
      if (!feat) return;
      const isHovered = hoveredId === id;

      if (isHovered) {
        layer.setStyle({
          color: '#047857',
          weight: Math.max(1.8, getStrokeWeight(activeTier, isScoped, z) + 0.7),
          opacity: 1,
          fillColor: lens === 'atlas' ? '#d1fae5' : '#fef08a',
          fillOpacity: 0.85,
        });
        layer.bringToFront();
        if (!layer.isTooltipOpen()) {
          layer.openTooltip();
        }
      } else {
        layer.setStyle(computeBaseStyle(feat, z));
        if (layer.isTooltipOpen()) {
          layer.closeTooltip();
        }
      }
    });
  }, [hoveredId, activeTier, isScoped, lens]);

  const handleZoomIn = () => {
    const map = mapRef.current;
    if (!map) return;
    map.setZoom(Math.min(map.getMaxZoom(), map.getZoom() + 0.8), {
      animate: true,
    });
  };
  const handleZoomOut = () => {
    const map = mapRef.current;
    if (!map) return;
    map.setZoom(Math.max(map.getMinZoom(), map.getZoom() - 0.8), {
      animate: true,
    });
  };
  const handleRefit = () => {
    if (mapRef.current && currentBoundsRef.current?.isValid()) {
      mapRef.current.flyToBounds(currentBoundsRef.current, getFitPadding());
    }
  };

  const supportsChoropleth =
    activeTier === 'division' ||
    activeTier === 'district' ||
    activeTier === 'upazila';

  const rampColors = getRampColors(lens);

  return (
    <div className="relative h-full w-full select-none bg-[#EAEFF2]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-Right Compass Rose & Lens Switcher */}
      <div className="pointer-events-none absolute right-3.5 top-3.5 z-[500] flex flex-col items-end gap-2.5 sm:right-4 sm:top-4">
        <CompassRose onClick={handleRefit} />

        {supportsChoropleth && (
          <div className="pointer-events-auto hidden flex-col items-end gap-1.5 sm:flex">
            <div className="inline-flex items-center gap-0.5 rounded-xl border border-slate-300/70 bg-white/92 p-0.5 shadow-sm backdrop-blur-md">
              <span className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <Layers className="inline h-3 w-3" />
              </span>
              {(
                [
                  { id: 'atlas', label: 'Atlas' },
                  { id: 'density', label: 'Density' },
                  { id: 'area', label: 'Area' },
                ] as Array<{ id: MapLens; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLens(item.id)}
                  className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                    lens === item.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {lens !== 'atlas' && (
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-300/70 bg-white/92 px-2.5 py-1 text-[10px] text-slate-600 shadow-xs backdrop-blur-md">
                <span>Low</span>
                <div className="flex overflow-hidden rounded-sm">
                  {rampColors.map((hex) => (
                    <span
                      key={hex}
                      className="h-2.5 w-4"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <span>High</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Zoom & Graticule Controls */}
      <div className="pointer-events-auto absolute right-3.5 top-36 z-[500] flex flex-col gap-1.5 sm:right-4 md:bottom-12 md:left-4 md:right-auto md:top-auto">
        <div className="flex flex-col overflow-hidden rounded-xl border border-slate-300/70 bg-white/92 shadow-sm backdrop-blur-md">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            className="flex h-8 w-8 cursor-pointer items-center justify-center border-b border-slate-100 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out"
            className="flex h-8 w-8 cursor-pointer items-center justify-center border-b border-slate-100 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRefit}
            aria-label="Fit current region"
            title="Fit current view"
            className="flex h-8 w-8 cursor-pointer items-center justify-center border-b border-slate-100 text-slate-600 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowGraticule((v) => !v)}
            aria-label="Toggle coordinate grid"
            title={showGraticule ? 'Hide Lat/Lon grid' : 'Show Lat/Lon grid'}
            className={`flex h-8 w-8 cursor-pointer items-center justify-center transition-colors ${
              showGraticule
                ? 'bg-emerald-50 text-emerald-700'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Cartographic Telemetry Bar: Scale Bar + Live Coordinates + Zoom */}
      <div className="pointer-events-none absolute bottom-3 left-4 z-[450] hidden items-center gap-3 rounded-lg border border-slate-300/70 bg-white/88 px-2.5 py-1 text-[11px] text-slate-600 shadow-xs backdrop-blur-md md:flex">
        {/* Graphic Scale Bar */}
        <div className="flex items-center gap-1.5">
          <div
            className="h-1.5 border-b-2 border-l-2 border-r-2 border-slate-700 transition-all duration-150"
            style={{ width: `${scaleBar.widthPx}px` }}
          />
          <span className="font-mono-num text-[10px] font-medium text-slate-700">
            {scaleBar.label}
          </span>
        </div>

        <span className="h-3 w-px bg-slate-200" />

        {/* Live Cursor Coordinates */}
        <span className="font-mono-num text-[10px] text-slate-600">
          {cursorCoords
            ? `${cursorCoords.lat.toFixed(4)}° N, ${cursorCoords.lng.toFixed(4)}° E`
            : '23.7200° N, 90.3500° E'}
        </span>

        <span className="h-3 w-px bg-slate-200" />

        <span className="font-mono-num text-[10px] font-medium text-slate-500">
          Z {zoomReadout.toFixed(1)}
        </span>
      </div>
    </div>
  );
};
