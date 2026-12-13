import type { Feature, FeatureCollection, Geometry } from 'geojson';

export type AdminTier = 'division' | 'district' | 'upazila' | 'union' | 'village';
export type AdminLevel = 'national' | AdminTier;

export interface AdminRegionProperties {
  id: string;
  pcode: string;
  parentPcode: string;
  divisionPcode: string;
  districtPcode?: string;
  upazilaPcode?: string;
  name: string;
  bnName: string;
  level: Exclude<AdminTier, 'village'>;
  isCityCorporation?: boolean;
  sourceType?: string;
  areaSqKm: number | null;
  population: number | null;
  centerLat: number | null;
  centerLon: number | null;
}

export type AdminFeature = Feature<Geometry, AdminRegionProperties>;
export type AdminFeatureCollection = FeatureCollection<Geometry, AdminRegionProperties>;

export interface VillagePoint {
  id: string;
  name: string;
  bnName: string;
  lat: number;
  lng: number;
  divisionPcode: string;
  districtPcode: string;
  upazilaPcode: string;
  unionId: string;
  unionName: string;
}

export interface BreadcrumbItem {
  level: AdminLevel;
  id: string;
  label: string;
}
