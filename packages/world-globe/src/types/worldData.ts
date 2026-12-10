export interface LocalizedName {
  ko: string;
  en: string;
}

export interface GeographicCoordinate {
  latitude: number;
  longitude: number;
}

export interface CitySource {
  dataset: string;
  snapshot: string;
  geonameId: number;
  modificationDate?: string;
}

export interface CityData extends GeographicCoordinate {
  id: string;
  geonameId: number;
  countryId: string;
  admin1Code: string;
  admin1Name: string;
  name: { local: string; en: string };
  population: number;
  /** Legacy data hint for larger markers. Absent values use the regular size. */
  mapTier?: number;
  colorAccent: string;
  timezone: string;
  source: CitySource;
  geometryMatch: "inside" | "coastal-tolerance";
  boundaryDistanceKm?: number;
}

export interface CountryData {
  id: string;
  isoAlpha3: string;
  m49Code: string;
  name: LocalizedName;
  targetCityCount?: number;
  regionId: string;
  colorAccent: string;
  labelCoordinate: GeographicCoordinate;
  geometryId: string;
  cities: CityData[];
}

export interface RegionData {
  id: string;
  name: LocalizedName;
  m49RegionCode: string;
  colorAccent: string;
  countries: CountryData[];
}

export interface WorldData {
  dataVersion: string;
  projection: "equirectangular-wgs84";
  sources: unknown[];
  regions: RegionData[];
}

export interface CountryGeometryData {
  id: string;
  path: string;
  minZoom: number;
}

export interface GeometryValidationException {
  countryId: string;
  cityId: string;
  reason: string;
  boundaryDistanceKm: number;
}

export interface WorldGeometryData {
  dataVersion: string;
  viewBox: [number, number, number, number];
  contentBounds: { x: number; y: number; width: number; height: number };
  countries: CountryGeometryData[];
  geometryValidationExceptions: GeometryValidationException[];
}

export interface WorldDataBundle {
  world: WorldData;
  geometry: WorldGeometryData;
}
