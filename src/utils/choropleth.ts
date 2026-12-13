import type { AdminFeature } from '../types/geo';

export type MapLens = 'atlas' | 'density' | 'area';

// 5-stop refined cartographic emerald-teal ramp
const DENSITY_RAMP = ['#ECFDF5', '#A7F3D0', '#34D399', '#059669', '#065F46'];
const AREA_RAMP = ['#F8FAFC', '#CCFBF1', '#5EEAD4', '#0D9488', '#115E59'];

export function getFeatureMetric(feat: AdminFeature, lens: MapLens): number | null {
  const { areaSqKm, population } = feat.properties;
  if (lens === 'area') {
    return typeof areaSqKm === 'number' && areaSqKm > 0 ? areaSqKm : null;
  }
  if (lens === 'density') {
    if (
      typeof population === 'number' &&
      population > 0 &&
      typeof areaSqKm === 'number' &&
      areaSqKm > 0
    ) {
      return population / areaSqKm;
    }
    return null;
  }
  return null;
}

export function buildQuantileBreaks(
  features: AdminFeature[],
  lens: MapLens
): number[] {
  if (lens === 'atlas') return [];
  const values = features
    .map((f) => getFeatureMetric(f, lens))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);

  if (values.length < 5) return [];
  const at = (q: number) => values[Math.min(values.length - 1, Math.floor(q * (values.length - 1)))];
  return [at(0.2), at(0.4), at(0.6), at(0.8)];
}

export function getChoroplethFill(
  feat: AdminFeature,
  lens: MapLens,
  breaks: number[]
): string {
  if (lens === 'atlas') return '#FAF9F6';
  const val = getFeatureMetric(feat, lens);
  if (val === null || breaks.length === 0) return '#F1F5F9';

  const ramp = lens === 'density' ? DENSITY_RAMP : AREA_RAMP;
  for (let i = 0; i < breaks.length; i++) {
    if (val <= breaks[i]) return ramp[i];
  }
  return ramp[ramp.length - 1];
}

export function getRampColors(lens: MapLens): string[] {
  return lens === 'density' ? DENSITY_RAMP : AREA_RAMP;
}
