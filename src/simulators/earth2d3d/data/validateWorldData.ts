import type {
  CityData,
  CountryData,
  CountryGeometryData,
  GeometryValidationException,
  RegionData,
  WorldData,
  WorldDataBundle,
  WorldGeometryData,
} from "./worldData.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`World data validation failed: ${message}`);
}

const isFiniteCoordinate = (latitude: unknown, longitude: unknown) =>
  typeof latitude === "number" && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
  typeof longitude === "number" && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;

const hasLocalizedName = (value: unknown) =>
  isRecord(value) && typeof value.ko === "string" && typeof value.en === "string";

const validateCity = (value: unknown, countryId: string): CityData => {
  assert(isRecord(value), `invalid city in ${countryId}`);
  assert(typeof value.id === "string" && value.id.length > 0, `city in ${countryId} has no id`);
  assert(value.countryId === countryId, `city ${value.id} has mismatched countryId`);
  assert(isFiniteCoordinate(value.latitude, value.longitude), `city ${value.id} has invalid coordinates`);
  assert(isRecord(value.name) && typeof value.name.local === "string" && typeof value.name.en === "string", `city ${value.id} has invalid name`);
  assert(value.role === "capital" || value.role === "primary" || value.role === "regional" || value.role === "strategic", `city ${value.id} has invalid role`);
  assert(value.mapTier === 1 || value.mapTier === 2 || value.mapTier === 3, `city ${value.id} has invalid map tier`);
  assert(typeof value.population === "number" && Number.isFinite(value.population) && value.population >= 0, `city ${value.id} has invalid population`);
  assert(typeof value.colorAccent === "string" && typeof value.admin1Code === "string" && typeof value.admin1Name === "string", `city ${value.id} has invalid display metadata`);
  assert(typeof value.geonameId === "number" && Number.isSafeInteger(value.geonameId) && value.geonameId > 0, `city ${value.id} has invalid GeoNames ID`);
  assert(isRecord(value.source) && value.source.dataset === "geonames" && value.source.geonameId === value.geonameId &&
    typeof value.source.snapshot === "string" && typeof value.source.modificationDate === "string", `city ${value.id} has invalid source`);
  assert(value.geometryMatch === "inside" || value.geometryMatch === "coastal-tolerance", `city ${value.id} has invalid geometryMatch`);
  return value as unknown as CityData;
};

const validateCountry = (value: unknown, regionId: string): CountryData => {
  assert(isRecord(value), `invalid country in ${regionId}`);
  assert(typeof value.id === "string" && value.id.length > 0, `country in ${regionId} has no id`);
  assert(value.regionId === regionId, `country ${value.id} has mismatched regionId`);
  assert(typeof value.geometryId === "string", `country ${value.id} has no geometryId`);
  assert(typeof value.isoAlpha3 === "string" && typeof value.m49Code === "string" && typeof value.colorAccent === "string", `country ${value.id} has invalid display metadata`);
  assert(hasLocalizedName(value.name), `country ${value.id} has invalid name`);
  assert(isRecord(value.labelCoordinate) && isFiniteCoordinate(value.labelCoordinate.latitude, value.labelCoordinate.longitude), `country ${value.id} has invalid labelCoordinate`);
  assert(Array.isArray(value.cities), `country ${value.id} has no cities`);
  const cities = value.cities.map((city) => validateCity(city, value.id as string));
  assert(value.targetCityCount === undefined || value.targetCityCount === cities.length, `country ${value.id} targetCityCount mismatch`);
  return { ...(value as unknown as CountryData), cities };
};

const validateRegion = (value: unknown): RegionData => {
  assert(isRecord(value), "invalid region");
  assert(typeof value.id === "string" && value.id.length > 0, "region has no id");
  assert(hasLocalizedName(value.name), `region ${value.id} has invalid name`);
  assert(Array.isArray(value.countries), `region ${value.id} has no countries`);
  const countries = value.countries.map((country) => validateCountry(country, value.id as string));
  return { ...(value as unknown as RegionData), countries };
};

const validateGeometryCountry = (value: unknown): CountryGeometryData => {
  assert(isRecord(value), "invalid country geometry");
  assert(typeof value.id === "string" && value.id.length > 0, "country geometry has no id");
  assert(typeof value.path === "string" && value.path.length > 0, `geometry ${value.id} has no path`);
  assert(typeof value.minZoom === "number" && Number.isFinite(value.minZoom), `geometry ${value.id} has invalid minimum zoom`);
  assert(!/[^MLZ0-9eE+.,\s-]/.test(value.path), `geometry ${value.id} contains unsupported SVG commands`);
  return value as unknown as CountryGeometryData;
};

const validateException = (value: unknown): GeometryValidationException => {
  assert(isRecord(value), "invalid geometry exception");
  assert(typeof value.cityId === "string" && typeof value.countryId === "string", "geometry exception has invalid ids");
  assert(typeof value.boundaryDistanceKm === "number" && Number.isFinite(value.boundaryDistanceKm) && value.boundaryDistanceKm >= 0, `geometry exception ${value.cityId} has invalid distance`);
  return value as unknown as GeometryValidationException;
};

const assertUnique = (values: string[], kind: string) => {
  assert(new Set(values).size === values.length, `duplicate ${kind} id`);
};

export const validateWorldData = (worldValue: unknown, geometryValue: unknown): WorldDataBundle => {
  assert(isRecord(worldValue), "world root is invalid");
  assert(isRecord(geometryValue), "geometry root is invalid");
  assert(typeof worldValue.dataVersion === "string" && worldValue.dataVersion.length > 0, "dataVersion missing");
  assert(worldValue.dataVersion === geometryValue.dataVersion, "dataVersion mismatch");
  assert(worldValue.projection === "equirectangular-wgs84", "unsupported projection");
  assert(Array.isArray(worldValue.regions), "regions missing");
  assert(Array.isArray(geometryValue.countries), "geometry countries missing");
  assert(Array.isArray(geometryValue.geometryValidationExceptions), "geometry exceptions missing");

  const regions = worldValue.regions.map(validateRegion);
  const countries = regions.flatMap((region) => region.countries);
  const cities = countries.flatMap((country) => country.cities);
  const geometryCountries = geometryValue.countries.map(validateGeometryCountry);
  const exceptions = geometryValue.geometryValidationExceptions.map(validateException);

  assertUnique(regions.map((region) => region.id), "region");
  assertUnique(countries.map((country) => country.id), "country");
  assertUnique(countries.map((country) => country.geometryId), "country geometry reference");
  assertUnique(cities.map((city) => city.id), "city");
  assertUnique(geometryCountries.map((country) => country.id), "geometry");

  const geometryIds = new Set(geometryCountries.map((country) => country.id));
  const referencedGeometryIds = new Set(countries.map((country) => country.geometryId));
  assert(countries.every((country) => geometryIds.has(country.geometryId)), "country references missing geometry");
  assert(geometryCountries.every((country) => referencedGeometryIds.has(country.id)), "geometry references missing country");

  const citiesById = new Map(cities.map((city) => [city.id, city]));
  const exceptionIds = new Set(exceptions.map((entry) => entry.cityId));
  const coastalCities = cities.filter((city) => city.geometryMatch === "coastal-tolerance");
  assert(exceptionIds.size === exceptions.length, "duplicate geometry exception city");
  for (const exception of exceptions) {
    const city = citiesById.get(exception.cityId);
    assert(city?.countryId === exception.countryId, `exception ${exception.cityId} country mismatch`);
    assert(city.geometryMatch === "coastal-tolerance", `exception ${exception.cityId} is not coastal-tolerance`);
    assert(city.boundaryDistanceKm === exception.boundaryDistanceKm, `exception ${exception.cityId} distance mismatch`);
  }
  assert(coastalCities.every((city) => exceptionIds.has(city.id)), "coastal city missing geometry exception");

  const viewBox = geometryValue.viewBox;
  const contentBounds = geometryValue.contentBounds;
  assert(Array.isArray(viewBox) && viewBox.length === 4 && viewBox.every((entry) => typeof entry === "number" && Number.isFinite(entry)), "invalid viewBox");
  assert(isRecord(contentBounds) && [contentBounds.x, contentBounds.y, contentBounds.width, contentBounds.height].every((entry) => typeof entry === "number" && Number.isFinite(entry)), "invalid contentBounds");
  assert(Number(contentBounds.width) > 0 && Number(contentBounds.height) > 0, "contentBounds dimensions must be positive");

  return {
    world: { ...(worldValue as unknown as WorldData), regions },
    geometry: {
      ...(geometryValue as unknown as WorldGeometryData),
      countries: geometryCountries,
      geometryValidationExceptions: exceptions,
    },
  };
};
