const radians = Math.PI / 180;
export const WORLD_HALF = 180;
export const WORLD_SIZE = WORLD_HALF * 2;
export const MERCATOR_LATITUDE_LIMIT = Math.atan(Math.sinh(Math.PI)) / radians;
const worldPadding = 4;

export interface NorthingBounds { bottom: number; top: number }

export function mercatorNorthing(latitude: number) {
  if (latitude >= MERCATOR_LATITUDE_LIMIT) return WORLD_HALF;
  if (latitude <= -MERCATOR_LATITUDE_LIMIT) return -WORLD_HALF;
  return Math.asinh(Math.tan(latitude * radians)) / radians;
}

export function mercatorLatitude(northing: number) {
  return Math.atan(Math.sinh(northing * radians)) / radians;
}

export interface FlatView {
  longitude: number;
  northing: number;
  scale: number;
  width: number;
  height: number;
  mapWidth: number;
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export const longitudeNear = (longitude: number, reference: number) =>
  reference + ((longitude - reference + WORLD_HALF) % WORLD_SIZE + WORLD_SIZE) % WORLD_SIZE - WORLD_HALF;

export function mapScale(width: number, height: number, zoom: number, cities: NorthingBounds) {
  const worldHeight = Math.min(WORLD_SIZE, cities.top - cities.bottom + worldPadding * 2);
  const worldScale = Math.min(width / WORLD_SIZE, height / worldHeight);
  // Fit the populated world at 1x and keep the globe's regional longitude scale.
  const globeScale = height * Math.min(1, width / height * 1.23) * radians
    / (2 * Math.tan(20 * radians) * 2.5);
  const blend = Math.min(1, (zoom - 1) / 5);
  return zoom * (worldScale + (globeScale - worldScale) * blend * blend * (3 - 2 * blend));
}

export function worldCenterNorthing(width: number, height: number, cities: NorthingBounds) {
  const halfHeight = height / (2 * mapScale(width, height, 1, cities));
  return Math.max(cities.top + worldPadding - halfHeight, Math.min(0, cities.bottom - worldPadding + halfHeight));
}

export function flatView(
  longitude: number, northing: number, width: number, height: number, zoom: number, cities: NorthingBounds,
): FlatView {
  const scale = mapScale(width, height, zoom, cities);
  const mapWidth = Math.min(width, WORLD_SIZE * scale);
  const halfWidth = mapWidth / (2 * scale);
  const halfHeight = height / (2 * scale);
  const northingLimit = Math.max(0, WORLD_HALF - halfHeight);
  northing = Math.max(-northingLimit, Math.min(northingLimit, northing));
  longitude = longitudeNear(longitude, 0);
  return {
    longitude, northing, scale, width, height, mapWidth,
    left: longitude - halfWidth, right: longitude + halfWidth,
    bottom: northing - halfHeight, top: northing + halfHeight,
  };
}

export function tileShift(view: FlatView, west: number, south: number, size: number) {
  const middle = west + size / 2;
  const shift = longitudeNear(middle, view.longitude) - middle;
  const bottom = mercatorNorthing(south);
  const top = mercatorNorthing(south + size);
  if (bottom >= top || bottom >= view.top || top <= view.bottom) return undefined;
  if (west + shift >= view.right || west + shift + size <= view.left) return undefined;
  return shift;
}

export const worldShifts = [-WORLD_SIZE, 0, WORLD_SIZE] as const;

export function seesWorld(view: FlatView, offset: number) {
  const epsilon = 1e-7;
  return view.left < WORLD_HALF + offset - epsilon && view.right > -WORLD_HALF + offset + epsilon;
}
