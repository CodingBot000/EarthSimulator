import type {
  CityData,
  CountryData,
  CountryGeometryData,
  RegionData,
  WorldDataBundle,
} from "../../types/worldData.js";

export interface WorldDataIndex {
  regionsById: Map<string, RegionData>;
  countriesById: Map<string, CountryData>;
  countriesByGeometryId: Map<string, CountryData>;
  citiesById: Map<string, CityData>;
  geometryById: Map<string, CountryGeometryData>;
  citiesByCountryId: Map<string, CityData[]>;
}

export const buildWorldDataIndex = ({ world, geometry }: WorldDataBundle): WorldDataIndex => {
  const regionsById = new Map<string, RegionData>();
  const countriesById = new Map<string, CountryData>();
  const countriesByGeometryId = new Map<string, CountryData>();
  const citiesById = new Map<string, CityData>();
  const geometryById = new Map(geometry.countries.map((country) => [country.id, country]));
  const citiesByCountryId = new Map<string, CityData[]>();

  for (const region of world.regions) {
    regionsById.set(region.id, region);
    for (const country of region.countries) {
      countriesById.set(country.id, country);
      countriesByGeometryId.set(country.geometryId, country);
      citiesByCountryId.set(country.id, country.cities);
      for (const city of country.cities) citiesById.set(city.id, city);
    }
  }

  return { regionsById, countriesById, countriesByGeometryId, citiesById, geometryById, citiesByCountryId };
};
