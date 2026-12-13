import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { topology } from 'topojson-server';
import { quantize, feature } from 'topojson-client';
import { presimplify, simplify, quantile } from 'topojson-simplify';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'data');

const SOURCES = {
  divisionsGeo:
    'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/geojson/bd/divisions.geojson',
  districtsGeo:
    'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/geojson/bd/districts.geojson',
  upazilasGeo:
    'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/geojson/bd/upazilas.geojson',
  unionsGeo:
    'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/geojson/bd/unions.geojson',
  divisionsMeta:
    'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/countries/bd/formats/divisions/divisions.json',
  districtsMeta:
    'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/countries/bd/formats/districts/districts.json',
  upazilasMeta:
    'https://raw.githubusercontent.com/imran110219/geo-vault/main/data/countries/bd/formats/upazilas/upazilas.json',
  settlementsIndex:
    'https://raw.githubusercontent.com/mohammadgolamrabbii/Bangladesh-Administrative-Atlas/main/data/settlements/index.json',
};

const LOCAL_CACHE = {
  divisionsGeo: '/tmp/bd_divisions.geojson',
  districtsGeo: '/tmp/bd_districts.geojson',
  upazilasGeo: '/tmp/bd_upazilas_inspect.geojson',
  unionsGeo: '/tmp/bd_unions.geojson',
  divisionsMeta: '/tmp/bd_divisions_meta.json',
  districtsMeta: '/tmp/bd_districts_meta.json',
  upazilasMeta: '/tmp/bd_upazilas_meta.json',
  settlementsIndex: '/tmp/bd_settlements_index.json',
};

const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

async function loadJson(key) {
  const cachedPath = LOCAL_CACHE[key];
  if (cachedPath && fs.existsSync(cachedPath)) {
    return JSON.parse(fs.readFileSync(cachedPath, 'utf8'));
  }
  const url = SOURCES[key];
  console.log(`Fetching ${url}...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  return res.json();
}

function extractPhpMyAdminTable(json) {
  const table = Array.isArray(json) ? json.find((item) => item.type === 'table') : null;
  return table?.data ?? [];
}

function toCompactTopoJson(geojson, objectName, quantileDrop = 0.92, quantization = 1e4) {
  const topo = topology({ [objectName]: geojson });
  const pre = presimplify(topo);
  const minWeight = quantile(pre, quantileDrop);
  const simplified = simplify(pre, minWeight);
  const quantized = quantize(simplified, quantization);

  const check = feature(quantized, quantized.objects[objectName]);
  const emptyCount = check.features.filter(
    (f) => !f.geometry || !('coordinates' in f.geometry) || f.geometry.coordinates.length === 0
  ).length;
  console.log(
    `${objectName}: ${check.features.length} features, empty geometries: ${emptyCount}`
  );
  return quantized;
}

function roundNum(value, decimals = 2) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Number(value.toFixed(decimals))
    : null;
}

// Compute bounding box of a GeoJSON geometry: [minX, minY, maxX, maxY]
function computeBBox(geometry) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const visitRing = (ring) => {
    for (const pt of ring) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
  };

  if (geometry.type === 'Polygon') {
    for (const ring of geometry.coordinates) visitRing(ring);
  } else if (geometry.type === 'MultiPolygon') {
    for (const poly of geometry.coordinates) {
      for (const ring of poly) visitRing(ring);
    }
  }
  return [minX, minY, maxX, maxY];
}

// Compute approximate centroid + geodesic area (sq km) from outer rings
function computeRingCentroidAndArea(ring) {
  let area = 0;
  let cx = 0;
  let cy = 0;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const x0 = ring[j][0];
    const y0 = ring[j][1];
    const x1 = ring[i][0];
    const y1 = ring[i][1];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  area *= 0.5;
  if (Math.abs(area) < 1e-12) {
    const pt = ring[0] || [90.35, 23.68];
    return { lon: pt[0], lat: pt[1], degArea: 0 };
  }
  return {
    lon: cx / (6 * area),
    lat: cy / (6 * area),
    degArea: Math.abs(area),
  };
}

function computePolygonMetrics(geometry) {
  const rings =
    geometry.type === 'Polygon'
      ? [geometry.coordinates[0]]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates.map((p) => p[0])
        : [];

  let best = { lon: 90.35, lat: 23.68, degArea: 0 };
  let totalDegArea = 0;
  for (const ring of rings) {
    if (!ring || ring.length < 3) continue;
    const m = computeRingCentroidAndArea(ring);
    totalDegArea += m.degArea;
    if (m.degArea >= best.degArea) best = m;
  }
  // Convert deg^2 to approx sq km around Bangladesh (~23.7N)
  const kmPerDegLat = 110.75;
  const kmPerDegLon = 111.32 * Math.cos((best.lat * Math.PI) / 180);
  const areaSqKm = totalDegArea * kmPerDegLat * kmPerDegLon;
  return {
    centerLon: roundNum(best.lon, 4),
    centerLat: roundNum(best.lat, 4),
    areaSqKm: roundNum(areaSqKm, 2),
  };
}

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonGeometry(x, y, geometry) {
  if (geometry.type === 'Polygon') {
    if (!pointInRing(x, y, geometry.coordinates[0])) return false;
    for (let i = 1; i < geometry.coordinates.length; i++) {
      if (pointInRing(x, y, geometry.coordinates[i])) return false;
    }
    return true;
  }
  if (geometry.type === 'MultiPolygon') {
    for (const poly of geometry.coordinates) {
      if (pointInRing(x, y, poly[0])) {
        let inHole = false;
        for (let i = 1; i < poly.length; i++) {
          if (pointInRing(x, y, poly[i])) {
            inHole = true;
            break;
          }
        }
        if (!inHole) return true;
      }
    }
  }
  return false;
}

function buildSpatialIndex(features) {
  return features.map((f) => ({
    feature: f,
    bbox: computeBBox(f.geometry),
  }));
}

function findContainingFeature(lon, lat, indexedFeatures) {
  for (const item of indexedFeatures) {
    const [minX, minY, maxX, maxY] = item.bbox;
    if (lon < minX || lon > maxX || lat < minY || lat > maxY) continue;
    if (pointInPolygonGeometry(lon, lat, item.feature.geometry)) {
      return item.feature;
    }
  }
  // Nearest centroid fallback if boundary edge/river rounding misses slightly
  let best = null;
  let bestDist = Infinity;
  for (const item of indexedFeatures) {
    const cLon = item.feature.properties.centerLon;
    const cLat = item.feature.properties.centerLat;
    if (typeof cLon !== 'number' || typeof cLat !== 'number') continue;
    const d = (lon - cLon) ** 2 + (lat - cLat) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = item.feature;
    }
  }
  return best;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const [
    divisionsGeo,
    districtsGeo,
    upazilasGeo,
    unionsGeo,
    divisionsMetaRaw,
    districtsMetaRaw,
    upazilasMetaRaw,
    settlementsIndex,
  ] = await Promise.all([
    loadJson('divisionsGeo'),
    loadJson('districtsGeo'),
    loadJson('upazilasGeo'),
    loadJson('unionsGeo'),
    loadJson('divisionsMeta'),
    loadJson('districtsMeta'),
    loadJson('upazilasMeta'),
    loadJson('settlementsIndex'),
  ]);

  const divisionsMeta = extractPhpMyAdminTable(divisionsMetaRaw);
  const districtsMeta = extractPhpMyAdminTable(districtsMetaRaw);
  const upazilasMeta = extractPhpMyAdminTable(upazilasMetaRaw);

  const divMetaMap = new Map(divisionsMeta.map((d) => [norm(d.name), d]));
  const distMetaMap = new Map(districtsMeta.map((d) => [norm(d.name), d]));
  const distIdToNormName = new Map(districtsMeta.map((d) => [String(d.id), norm(d.name)]));
  const distPcodeToNormName = new Map(
    districtsGeo.features.map((f) => [f.properties.pcode, norm(f.properties.name)])
  );
  const distPcodeToDivPcode = new Map(
    districtsGeo.features.map((f) => [f.properties.pcode, f.properties.parent_pcode])
  );

  const upazMetaMap = new Map();
  for (const u of upazilasMeta) {
    const distName = distIdToNormName.get(String(u.district_id));
    if (distName) {
      upazMetaMap.set(`${distName}:${norm(u.name)}`, u);
    }
  }

  // 1. Enrich Divisions
  const enrichedDivisions = {
    type: 'FeatureCollection',
    features: divisionsGeo.features.map((f) => {
      const p = f.properties;
      const meta = divMetaMap.get(norm(p.name));
      return {
        type: 'Feature',
        geometry: f.geometry,
        properties: {
          id: p.pcode,
          pcode: p.pcode,
          parentPcode: 'BD',
          divisionPcode: p.pcode,
          name: p.source_name || p.name,
          bnName: p.bn_name || meta?.bn_name || '',
          level: 'division',
          areaSqKm: roundNum(p.area_sqkm ?? Number(meta?.area_sqkm)),
          population: meta?.population ? Number(meta.population) : null,
          centerLat: roundNum(p.center_lat, 4),
          centerLon: roundNum(p.center_lon, 4),
        },
      };
    }),
  };

  // 2. Enrich Districts
  const enrichedDistricts = {
    type: 'FeatureCollection',
    features: districtsGeo.features.map((f) => {
      const p = f.properties;
      const meta = distMetaMap.get(norm(p.name));
      return {
        type: 'Feature',
        geometry: f.geometry,
        properties: {
          id: p.pcode,
          pcode: p.pcode,
          parentPcode: p.parent_pcode,
          divisionPcode: p.parent_pcode,
          districtPcode: p.pcode,
          name: p.source_name || p.name,
          bnName: p.bn_name || meta?.bn_name || '',
          level: 'district',
          areaSqKm: roundNum(p.area_sqkm ?? Number(meta?.area_sqkm)),
          population: meta?.population ? Number(meta.population) : null,
          centerLat: roundNum(p.center_lat, 4),
          centerLon: roundNum(p.center_lon, 4),
        },
      };
    }),
  };

  // 3. Enrich Upazilas (+ City Corporations)
  const enrichedUpazilas = {
    type: 'FeatureCollection',
    features: upazilasGeo.features.map((f) => {
      const p = f.properties;
      const distNorm = distPcodeToNormName.get(p.parent_pcode) || '';
      const meta = upazMetaMap.get(`${distNorm}:${norm(p.name)}`);
      const isCityCorp = /city corporation/i.test(p.name);
      return {
        type: 'Feature',
        geometry: f.geometry,
        properties: {
          id: p.pcode,
          pcode: p.pcode,
          parentPcode: p.parent_pcode,
          divisionPcode: distPcodeToDivPcode.get(p.parent_pcode) || '',
          districtPcode: p.parent_pcode,
          upazilaPcode: p.pcode,
          name: p.source_name || p.name,
          bnName: p.bn_name || meta?.bn_name || '',
          level: 'upazila',
          isCityCorporation: isCityCorp,
          areaSqKm: roundNum(p.area_sqkm ?? Number(meta?.area_sqkm)),
          population: meta?.population ? Number(meta.population) : null,
          centerLat: roundNum(p.center_lat, 4),
          centerLon: roundNum(p.center_lon, 4),
        },
      };
    }),
  };

  // 4. Enrich Unions (ADM4) via spatial join to Upazila polygons
  const upazilaIndex = buildSpatialIndex(enrichedUpazilas.features);
  const enrichedUnions = {
    type: 'FeatureCollection',
    features: unionsGeo.features.map((f, idx) => {
      const p = f.properties;
      const metrics = computePolygonMetrics(f.geometry);
      const parentUpazila = findContainingFeature(
        metrics.centerLon,
        metrics.centerLat,
        upazilaIndex
      );
      const upazilaPcode = parentUpazila?.properties.pcode || '';
      const districtPcode = parentUpazila?.properties.districtPcode || '';
      const divisionPcode = parentUpazila?.properties.divisionPcode || '';
      const unionId = p.id || `bd-admin4-${idx}`;

      return {
        type: 'Feature',
        geometry: f.geometry,
        properties: {
          id: unionId,
          pcode: unionId,
          parentPcode: upazilaPcode,
          divisionPcode,
          districtPcode,
          upazilaPcode,
          name: p.name || `Union ${idx + 1}`,
          bnName: '',
          level: 'union',
          sourceType: p.source_type || 'union_or_pourashava',
          areaSqKm: metrics.areaSqKm,
          population: null,
          centerLat: metrics.centerLat,
          centerLon: metrics.centerLon,
        },
      };
    }),
  };

  // 5. Build compact Villages / Settlements dataset (52,949+ points)
  const unionIndex = buildSpatialIndex(enrichedUnions.features);
  const upazilaByDistAndName = new Map();
  for (const u of enrichedUpazilas.features) {
    upazilaByDistAndName.set(
      `${u.properties.districtPcode}:${norm(u.properties.name)}`,
      u.properties
    );
  }
  const distByName = new Map(
    enrichedDistricts.features.map((d) => [norm(d.properties.name), d.properties])
  );
  // Common spelling aliases between Atlas & HDX COD-AB
  const DIST_ALIASES = {
    cumilla: 'comilla',
    chattogram: 'chattagram',
    bogura: 'bogra',
    jashore: 'jessore',
    barishal: 'barisal',
    chapainawabganj: 'nawabganj',
    chapainawabgonj: 'nawabganj',
  };

  const villageRows = [];
  // Store unique parent hierarchy lookup tables to keep JSON ultra-compact
  // Each row: [id, name, bnName, lat, lng, divPcode, distPcode, upazilaPcode, unionId, unionName]
  for (const entry of settlementsIndex) {
    const localFile = `/tmp/bd_villages/${entry.district_slug}.json`;
    let data;
    if (fs.existsSync(localFile)) {
      data = JSON.parse(fs.readFileSync(localFile, 'utf8'));
    } else {
      const url = `https://raw.githubusercontent.com/mohammadgolamrabbii/Bangladesh-Administrative-Atlas/main/${entry.file}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to fetch ${url}`);
      data = await res.json();
    }

    const normDist = norm(entry.district_en);
    const distProps =
      distByName.get(normDist) || distByName.get(DIST_ALIASES[normDist] || '');

    for (const s of data.settlements || []) {
      if (typeof s.lat !== 'number' || typeof s.lng !== 'number') continue;

      let unionMatch = null;
      // Fast spatial match to Union (which carries Upazila + District + Division!)
      for (const item of unionIndex) {
        const [minX, minY, maxX, maxY] = item.bbox;
        if (s.lng < minX || s.lng > maxX || s.lat < minY || s.lat > maxY) continue;
        if (pointInPolygonGeometry(s.lng, s.lat, item.feature.geometry)) {
          unionMatch = item.feature;
          break;
        }
      }

      let divPcode = unionMatch?.properties.divisionPcode || distProps?.divisionPcode || '';
      let distPcode = unionMatch?.properties.districtPcode || distProps?.pcode || '';
      let upazilaPcode = unionMatch?.properties.upazilaPcode || '';
      const unionId = unionMatch?.properties.id || '';
      const unionName = unionMatch?.properties.name || s.union_en || '';

      if (!upazilaPcode && distPcode && s.upazila_en) {
        const uMatch = upazilaByDistAndName.get(`${distPcode}:${norm(s.upazila_en)}`);
        if (uMatch) upazilaPcode = uMatch.pcode;
      }
      if (!upazilaPcode) {
        const nearUpaz = findContainingFeature(s.lng, s.lat, upazilaIndex);
        if (nearUpaz) {
          upazilaPcode = nearUpaz.properties.pcode;
          if (!distPcode) distPcode = nearUpaz.properties.districtPcode;
          if (!divPcode) divPcode = nearUpaz.properties.divisionPcode;
        }
      }

      villageRows.push([
        s.id,
        s.name_en || s.name_display || 'Village',
        s.name_bn || '',
        roundNum(s.lat, 5),
        roundNum(s.lng, 5),
        divPcode,
        distPcode,
        upazilaPcode,
        unionId,
        unionName,
      ]);
    }
  }

  console.log(`Processed ${villageRows.length} villages`);

  const divTopo = toCompactTopoJson(enrichedDivisions, 'divisions', 0.55, 1e5);
  const distTopo = toCompactTopoJson(enrichedDistricts, 'districts', 0.58, 1e5);
  const upazTopo = toCompactTopoJson(enrichedUpazilas, 'upazilas', 0.62, 1e5);
  const unionTopo = toCompactTopoJson(enrichedUnions, 'unions', 0.68, 1e5);

  const writeFile = (filename, data) => {
    const outPath = path.join(OUT_DIR, filename);
    fs.writeFileSync(outPath, JSON.stringify(data));
    const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
    console.log(`Wrote ${filename} (${kb} KB)`);
  };

  writeFile('bd-divisions.topo.json', divTopo);
  writeFile('bd-districts.topo.json', distTopo);
  writeFile('bd-upazilas.topo.json', upazTopo);
  writeFile('bd-unions.topo.json', unionTopo);
  writeFile('bd-villages.json', { count: villageRows.length, rows: villageRows });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
