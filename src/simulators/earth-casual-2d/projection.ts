export interface FlatView {
  longitude: number;
  latitude: number;
  scale: number;
  width: number;
  height: number;
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export const longitudeNear = (longitude: number, reference: number) =>
  reference + ((longitude - reference + 180) % 360 + 360) % 360 - 180;

export function mapScale(width: number, height: number, zoom: number) {
  const worldScale = Math.min(width / 360, height / 180);
  // Fit the whole world at 1x, then approach the globe's regional scale.
  const globeScale = height * Math.min(1, width / height * 1.23) * Math.PI / 180
    / (2 * Math.tan(20 * Math.PI / 180) * 2.5);
  const blend = Math.min(1, (zoom - 1) / 5);
  return zoom * (worldScale + (globeScale - worldScale) * blend * blend * (3 - 2 * blend));
}

export function flatView(longitude: number, latitude: number, width: number, height: number, zoom: number): FlatView {
  const scale = mapScale(width, height, zoom);
  const halfWidth = width / (2 * scale);
  const halfHeight = height / (2 * scale);
  const latitudeLimit = Math.max(0, 90 - halfHeight);
  latitude = Math.max(-latitudeLimit, Math.min(latitudeLimit, latitude));
  longitude = longitudeNear(longitude, 0);
  return {
    longitude, latitude, scale, width, height,
    left: longitude - halfWidth, right: longitude + halfWidth,
    bottom: latitude - halfHeight, top: latitude + halfHeight,
  };
}

export function tileShift(view: FlatView, west: number, south: number, size: number) {
  const middle = west + size / 2;
  const shift = longitudeNear(middle, view.longitude) - middle;
  if (south >= view.top || south + size <= view.bottom) return undefined;
  if (west + shift >= view.right || west + shift + size <= view.left) return undefined;
  return shift;
}

export const worldShifts = [-360, 0, 360] as const;

export function seesWorld(view: FlatView, offset: number) {
  const epsilon = 1e-7;
  return view.left < 180 + offset - epsilon && view.right > -180 + offset + epsilon;
}
