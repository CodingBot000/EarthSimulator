import type { GeographicCoordinate } from "./data/worldData";

export interface Marker {
  id: number;
  coordinate: GeographicCoordinate;
}

export interface Route {
  id: number;
  points: readonly GeographicCoordinate[];
  segments: readonly (readonly GeographicCoordinate[])[];
}

export interface Overlays {
  readonly markers: readonly Marker[];
  readonly routes: readonly Route[];
  readonly draft?: Route;
}

export const markerColor = "#ff6b86";
export const routeColor = "#db9aff";

function appendSamples(segment: GeographicCoordinate[], to: GeographicCoordinate) {
  const from = segment.at(-1)!;
  const latitudeDelta = to.latitude - from.latitude;
  const longitudeDelta = to.longitude - from.longitude;
  // Small steps keep the 3D line above the surface between sampled points.
  const steps = Math.ceil(Math.max(Math.abs(latitudeDelta), Math.abs(longitudeDelta)) / 2);
  for (let step = 1; step < steps; step++) {
    segment.push({
      latitude: from.latitude + latitudeDelta * step / steps,
      longitude: from.longitude + longitudeDelta * step / steps,
    });
  }
  if (steps > 0) segment.push(to);
}

export function createRoute(id: number, points: readonly GeographicCoordinate[]): Route {
  if (!points.length) return { id, points, segments: [] };

  let segment = [points[0]];
  const segments = [segment];
  for (const point of points.slice(1)) {
    const from = segment.at(-1)!;
    const difference = point.longitude - from.longitude;
    let longitude = point.longitude;
    if (difference > 180) longitude -= 360;
    if (difference < -180) longitude += 360;

    if (longitude > 180 || longitude < -180) {
      const seam = longitude > 180 ? 180 : -180;
      const fraction = (seam - from.longitude) / (longitude - from.longitude);
      const latitude = from.latitude + (point.latitude - from.latitude) * fraction;
      appendSamples(segment, { latitude, longitude: seam });
      segment = [{ latitude, longitude: -seam }];
      segments.push(segment);
      longitude = point.longitude;
    }

    appendSamples(segment, { latitude: point.latitude, longitude });
  }

  return { id, points, segments: segments.filter((segment) => segment.length > 1) };
}
