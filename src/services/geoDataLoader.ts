import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type {
  AdminFeature,
  AdminFeatureCollection,
  AdminRegionProperties,
  AdminTier,
  VillagePoint,
} from '../types/geo';

type PolygonTier = Exclude<AdminTier, 'village'>;

interface SourceConfig {
  localTopo: string;
  topoObjectKey: string;
  remoteGeoJson: string;
  fallbackGeoJson?: string;
}

const BASE = import.meta.env.BASE_URL;

const LAYER_SOURCES: Record<PolygonTier, SourceConfig> = {
  division: {
    localTopo: `${BASE}data/bd-divisions.topo.json`,
    topoObjectKey: 'divisions',
    remoteGeoJson:
      'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/geojson/bd/divisions.geojson',
    fallbackGeoJson:
      'https://raw.githubusercontent.com/yasserius/bangladesh_geojson_shapefile/main/small/small_bangladesh_geojson_adm1_8_divisions_bibhags.json',
  },
  district: {
    localTopo: `${BASE}data/bd-districts.topo.json`,
    topoObjectKey: 'districts',
    remoteGeoJson:
      'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/geojson/bd/districts.geojson',
    fallbackGeoJson:
      'https://raw.githubusercontent.com/yasserius/bangladesh_geojson_shapefile/main/small/small_bangladesh_geojson_adm2_64_districts_zillas.json',
  },
  upazila: {
    localTopo: `${BASE}data/bd-upazilas.topo.json`,
    topoObjectKey: 'upazilas',
    remoteGeoJson:
      'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/geojson/bd/upazilas.geojson',
    fallbackGeoJson:
      'https://raw.githubusercontent.com/yasserius/bangladesh_geojson_shapefile/main/small/small_bangladesh_geojson_adm3_492_upozila.json',
  },
  union: {
    localTopo: `${BASE}data/bd-unions.topo.json`,
    topoObjectKey: 'unions',
    remoteGeoJson:
      'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/geojson/bd/unions.geojson',
    fallbackGeoJson:
      'https://raw.githubusercontent.com/yasserius/bangladesh_geojson_shapefile/main/small/small_bangladesh_geojson_adm4_5160_unions_thanas.json',
  },
};

const cache = new Map<
  PolygonTier,
  Promise<{ collection: AdminFeatureCollection; source: string }>
>();
let villagesCache: Promise<VillagePoint[]> | null = null;

function normalizeProperties(
  raw: Record<string, unknown>,
  tier: PolygonTier,
  index: number
): AdminRegionProperties {
  const name = String(
    raw.name ||
      raw.source_name ||
      raw.ADM4_EN ||
      raw.ADM3_EN ||
      raw.ADM2_EN ||
      raw.ADM1_EN ||
      raw.shapeName ||
      `Region ${index + 1}`
  ).trim();

  const pcode = String(
    raw.pcode ||
      raw.id ||
      raw.ADM4_PCODE ||
      raw.ADM3_PCODE ||
      raw.ADM2_PCODE ||
      raw.ADM1_PCODE ||
      `${tier}-${index}`
  );

  const parentPcode = String(
    raw.parentPcode ||
      raw.parent_pcode ||
      (tier === 'division' ? 'BD' : '')
  );

  const divisionPcode = String(
    raw.divisionPcode ||
      (tier === 'division' ? pcode : tier === 'district' ? parentPcode : '')
  );

  const districtPcode =
    raw.districtPcode !== undefined
      ? String(raw.districtPcode)
      : tier === 'district'
        ? pcode
        : tier === 'upazila'
          ? parentPcode
          : undefined;

  const upazilaPcode =
    raw.upazilaPcode !== undefined
      ? String(raw.upazilaPcode)
      : tier === 'upazila'
        ? pcode
        : tier === 'union'
          ? parentPcode
          : undefined;

  const areaRaw = raw.areaSqKm ?? raw.area_sqkm;
  const popRaw = raw.population;

  return {
    id: pcode,
    pcode,
    parentPcode,
    divisionPcode,
    districtPcode,
    upazilaPcode,
    name,
    bnName: String(raw.bnName || raw.bn_name || ''),
    level: tier,
    isCityCorporation: Boolean(raw.isCityCorporation) || /city corporation/i.test(name),
    sourceType: raw.sourceType ? String(raw.sourceType) : undefined,
    areaSqKm: typeof areaRaw === 'number' && Number.isFinite(areaRaw) ? areaRaw : null,
    population: typeof popRaw === 'number' && Number.isFinite(popRaw) ? popRaw : null,
    centerLat:
      typeof raw.centerLat === 'number'
        ? raw.centerLat
        : typeof raw.center_lat === 'number'
          ? raw.center_lat
          : null,
    centerLon:
      typeof raw.centerLon === 'number'
        ? raw.centerLon
        : typeof raw.center_lon === 'number'
          ? raw.center_lon
          : null,
  };
}

function normalizeCollection(
  collection: GeoJSON.FeatureCollection,
  tier: PolygonTier
): AdminFeatureCollection {
  const features: AdminFeature[] = (collection.features || [])
    .filter((f) => Boolean(f.geometry))
    .map(
      (f, idx): AdminFeature => ({
        type: 'Feature',
        id: String(
          (f.properties as Record<string, unknown> | null)?.pcode ??
            (f.properties as Record<string, unknown> | null)?.id ??
            `${tier}-${idx}`
        ),
        geometry: f.geometry,
        properties: normalizeProperties(
          (f.properties as Record<string, unknown>) || {},
          tier,
          idx
        ),
      })
    )
    .sort((a, b) => a.properties.name.localeCompare(b.properties.name));

  return {
    type: 'FeatureCollection',
    features,
  };
}

async function fetchWithTimeout(url: string, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${url}`);
    }
    return response;
  } finally {
    window.clearTimeout(timer);
  }
}

function parseGeoOrTopo(
  payload: unknown,
  tier: PolygonTier,
  topoObjectKey: string
): AdminFeatureCollection {
  const data = payload as Record<string, unknown>;
  if (data && data.type === 'Topology' && data.objects) {
    const topology = data as unknown as Topology;
    const objectKey =
      topoObjectKey in topology.objects
        ? topoObjectKey
        : Object.keys(topology.objects)[0];
    const geojson = feature(
      topology,
      topology.objects[objectKey] as GeometryCollection
    ) as unknown as GeoJSON.FeatureCollection;
    return normalizeCollection(geojson, tier);
  }

  if (data && data.type === 'FeatureCollection') {
    return normalizeCollection(data as unknown as GeoJSON.FeatureCollection, tier);
  }

  throw new Error(`Unsupported boundary payload format for ${tier}`);
}

export function loadAdminLayer(
  tier: PolygonTier
): Promise<{ collection: AdminFeatureCollection; source: string }> {
  const existing = cache.get(tier);
  if (existing) return existing;

  const config = LAYER_SOURCES[tier];

  const promise = (async () => {
    const candidates: Array<{ url: string; label: string; timeoutMs: number }> = [
      { url: config.localTopo, label: 'Local TopoJSON', timeoutMs: 12000 },
      { url: config.remoteGeoJson, label: 'GitHub geo-vault GeoJSON', timeoutMs: 25000 },
    ];
    if (config.fallbackGeoJson) {
      candidates.push({
        url: config.fallbackGeoJson,
        label: 'GitHub fallback GeoJSON',
        timeoutMs: 25000,
      });
    }

    let lastError: unknown = null;
    for (const candidate of candidates) {
      try {
        const res = await fetchWithTimeout(candidate.url, candidate.timeoutMs);
        const json = await res.json();
        const collection = parseGeoOrTopo(json, tier, config.topoObjectKey);
        if (collection.features.length > 0) {
          return { collection, source: candidate.label };
        }
      } catch (err) {
        lastError = err;
      }
    }

    cache.delete(tier);
    throw lastError instanceof Error
      ? lastError
      : new Error(`Failed to load ${tier} boundary data`);
  })();

  cache.set(tier, promise);
  return promise;
}

type VillageTuple = [
  string, // id
  string, // name
  string, // bnName
  number, // lat
  number, // lng
  string, // divisionPcode
  string, // districtPcode
  string, // upazilaPcode
  string, // unionId
  string, // unionName
];

export function loadVillages(): Promise<VillagePoint[]> {
  if (villagesCache) return villagesCache;

  villagesCache = (async () => {
    const res = await fetchWithTimeout(`${BASE}data/bd-villages.json`, 25000);
    const json = (await res.json()) as { rows: VillageTuple[] };
    const rows = json.rows || [];
    const points: VillagePoint[] = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      points[i] = {
        id: r[0],
        name: r[1],
        bnName: r[2],
        lat: r[3],
        lng: r[4],
        divisionPcode: r[5],
        districtPcode: r[6],
        upazilaPcode: r[7],
        unionId: r[8],
        unionName: r[9],
      };
    }
    return points;
  })().catch((err) => {
    villagesCache = null;
    throw err;
  });

  return villagesCache;
}
