import * as THREE from "three";
import { fetchAsset, geographicToCartesian } from "./geography";

const displayLevels = ["1", "2A", "2B", "3A", "3B", "4"] as const;
export type CityLevel = typeof displayLevels[number];

const levelPriority = { "1": 0, "2A": 1, "2B": 2, "3A": 3, "3B": 4, "4": 5 } satisfies Record<CityLevel, number>;
const minimumZoom = { "1": 1, "2A": 2.5, "2B": 4, "3A": 6, "3B": 12, "4": 21 } satisfies Record<CityLevel, number>;
const regionalTileSize = 15;
const localTileSize = 5;

type CityRow = [
  id: string, name: string, longitude: number, latitude: number, level: CityLevel,
  population: number, mapRank: number | null, geonameId: number,
  country: string, admin1: string, admin2: string, feature: string, timezone: string,
  sourceName?: string | null, wikidataId?: string | null, residentPopulation?: number | null,
  islandRepresentative?: boolean, islandAreaKm2?: number,
];

export interface CityPointIndex {
  count: number;
  tiles: [key: string, start: number, count: number][];
}

interface CityIndex {
  overview: CityRow[];
  regional: string[];
  local: string[];
  points: CityPointIndex;
  subregions: Partial<Record<string, [code: string, name: string]>>;
  residentMonth: string | null;
}

export interface City {
  id: string;
  geonameId: number;
  name: string;
  level: CityLevel;
  population: number;
  mapRank: number;
  position: THREE.Vector3;
  longitude: number;
  latitude: number;
  country: string;
  residentPopulation?: number;
  islandRepresentative: boolean;
  islandAreaKm2: number;
}

export interface CityPointTarget {
  geonameId: number;
  group: number;
  west: number;
  south: number;
}

export interface CityPointHit extends CityPointTarget {
  distanceSquared: number;
}

export function cityLevelAtZoom(zoom: number): CityLevel {
  return displayLevels.findLast((level) => zoom >= minimumZoom[level]) ?? "1";
}

export function isCityLevelVisible(level: CityLevel, maximum: CityLevel) {
  return levelPriority[level] <= levelPriority[maximum];
}

export async function loadCityIndex(signal: AbortSignal): Promise<CityIndex> {
  return (await fetchAsset("cities.json", signal)).json();
}

function decodeCities(rows: CityRow[]): City[] {
  return rows.map((row) => {
    const [id, name, longitude, latitude, level, population, mapRank, geonameId, country] = row;
    return {
      id, geonameId, name, level, population, mapRank: mapRank ?? 99, country, longitude, latitude,
      residentPopulation: row[15] ?? undefined,
      islandRepresentative: row[16] ?? false,
      islandAreaKm2: row[17] ?? 0,
      position: geographicToCartesian({ latitude, longitude }, 1.002),
    };
  });
}

function cityOrder(a: City, b: City) {
  return levelPriority[a.level] - levelPriority[b.level]
    || Number(b.islandRepresentative) - Number(a.islandRepresentative)
    || b.islandAreaKm2 - a.islandAreaKm2
    || a.mapRank - b.mapRank || b.population - a.population;
}

export function cityTileBounds(key: string, size: number) {
  const [west, south] = key.split("_").map(Number);
  return {
    west, south, size,
    bounds: new THREE.Sphere(
      geographicToCartesian({ latitude: south + size / 2, longitude: west + size / 2 }, 1.002),
      THREE.MathUtils.degToRad(size) * 0.73,
    ),
  };
}

function tileUrl(key: string, directory: string) {
  return `city-data/${directory}/${key}.json`;
}

function tileBounds(keys: string[], size: number, directory: string) {
  return keys.map((key) => ({ ...cityTileBounds(key, size), url: tileUrl(key, directory) }));
}

export function createCityCatalog(index: CityIndex, invalidate: () => void) {
  const overview = decodeCities(index.overview).sort(cityOrder);
  const worldById = new Map(overview.map((city) => [city.geonameId, city]));
  const regional = tileBounds(index.regional, regionalTileSize, "regional");
  const local = tileBounds(index.local, localTileSize, "local");
  const loaded = new Map<string, City[]>();
  const pending = new Map<string, {
    controller: AbortController;
    selection: boolean;
    result: Promise<City[] | undefined>;
  }>();
  const failed = new Set<string>();
  const frustum = new THREE.Frustum();
  const projection = new THREE.Matrix4();
  let visible: City[] = overview;
  let readyTiles: string[] = [];
  let visibleTiles = new Set<string>();

  function requestTile(url: string, selection = false) {
    const existing = pending.get(url);
    if (existing) {
      existing.selection ||= selection;
      return existing.result;
    }
    const controller = new AbortController();
    const result = fetchAsset(url, controller.signal).then((r): Promise<CityRow[]> => r.json())
      .then((rows) => {
        if (controller.signal.aborted) return undefined;
        const cities = decodeCities(rows);
        loaded.set(url, cities);
        failed.delete(url);
        invalidate();
        return cities;
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          failed.add(url);
          invalidate();
        }
        return undefined;
      })
      .finally(() => {
        if (pending.get(url)?.controller === controller) pending.delete(url);
      });
    pending.set(url, { controller, selection, result });
    return result;
  }

  type Tile = ReturnType<typeof tileBounds>[number];

  function updateForRegion(level: CityLevel, intersects: (tile: Tile) => boolean) {
    const wanted = [
      ...(level !== "1" ? regional.filter(intersects) : []),
      ...(level === "4" ? local.filter(intersects) : []),
    ].map(({ url }) => url);
    visibleTiles = new Set(wanted);
    for (const [url, request] of pending) {
      if (visibleTiles.has(url) || request.selection) continue;
      request.controller.abort();
      pending.delete(url);
    }
    for (const url of failed) if (!visibleTiles.has(url)) failed.delete(url);
    for (const url of wanted) {
      if (!loaded.has(url) && !pending.has(url) && !failed.has(url)) void requestTile(url);
    }

    const nextReady = wanted.filter((url) => loaded.has(url));
    if (nextReady.length !== readyTiles.length || nextReady.some((url, i) => url !== readyTiles[i])) {
      readyTiles = nextReady;
      visible = [...overview, ...readyTiles.flatMap((url) => loaded.get(url)!)].sort(cityOrder);
    }
    for (const url of loaded.keys()) {
      if (loaded.size <= 64) break;
      if (!visibleTiles.has(url)) loaded.delete(url);
    }
    return visible;
  }

  return {
    updateForRegion,
    update(camera: THREE.PerspectiveCamera, level: CityLevel) {
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      return updateForRegion(level, ({ bounds }) =>
        bounds.center.dot(camera.position) > 0 && frustum.intersectsSphere(bounds));
    },
    async resolve({ geonameId, group, west, south }: CityPointTarget) {
      if (group === 0) return worldById.get(geonameId);
      const size = group === 1 ? regionalTileSize : localTileSize;
      const key = `${Math.floor(west / size) * size}_${Math.floor(south / size) * size}`;
      const url = tileUrl(key, group === 1 ? "regional" : "local");
      const cities = loaded.get(url) ?? await requestTile(url, true);
      return cities?.find((city) => city.geonameId === geonameId);
    },
    hasFailedDetail: () => [...failed].some((url) => visibleTiles.has(url)),
    retryDetail() {
      failed.clear();
      invalidate();
    },
    dispose() {
      for (const request of pending.values()) request.controller.abort();
      pending.clear();
      loaded.clear();
    },
  };
}

const areaNames = new Intl.DisplayNames("ko", { type: "region", fallback: "none" });
const populationFormat = new Intl.NumberFormat("ko-KR");
const subregionNames: Partial<Record<string, string>> = {
  "005": "남아메리카", "011": "서아프리카", "013": "중앙아메리카", "014": "동아프리카",
  "015": "북아프리카", "017": "중앙아프리카", "018": "남아프리카", "021": "북아메리카",
  "029": "카리브해", "030": "동아시아", "034": "남아시아", "035": "동남아시아", "039": "남유럽",
  "053": "호주·뉴질랜드", "054": "멜라네시아", "057": "미크로네시아", "061": "폴리네시아",
  "143": "중앙아시아", "145": "서아시아", "151": "동유럽", "154": "북유럽", "155": "서유럽",
};

export function cityDescription(city: City, index: CityIndex) {
  const country = /^[A-Z]{2}$/.test(city.country) ? areaNames.of(city.country) : undefined;
  const subregion = index.subregions[city.country];
  const area = subregion ? subregionNames[subregion[0]] ?? areaNames.of(subregion[0]) ?? subregion[1] : undefined;
  const population = city.residentPopulation === undefined
    ? city.population > 0 && `인구 ${populationFormat.format(city.population)}명 · GeoNames`
    : `주민등록 ${populationFormat.format(city.residentPopulation)}명 (${index.residentMonth})`;
  return [country, area, population].filter(Boolean).join(" · ");
}
