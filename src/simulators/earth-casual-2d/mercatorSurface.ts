import { decodeSurface, type SurfaceData } from "../earth3d-casual/geography";
import { MERCATOR_LATITUDE_LIMIT, mercatorNorthing } from "./projection";

type Vertex = [longitude: number, latitude: number];

function longitudeAt(latitude: number, a: Vertex, b: Vertex) {
  return a[0] + (b[0] - a[0]) * (latitude - a[1]) / (b[1] - a[1]);
}

function clipPolygon(vertices: Vertex[], latitude: number, north: boolean): Vertex[] {
  const clipped: Vertex[] = [];
  let previous = vertices.at(-1);
  for (const current of vertices) {
    const inside = north ? current[1] <= latitude : current[1] >= latitude;
    const previousInside = previous && (north ? previous[1] <= latitude : previous[1] >= latitude);
    if (previous && previousInside !== inside) clipped.push([longitudeAt(latitude, previous, current), latitude]);
    if (inside) clipped.push(current);
    previous = current;
  }
  return clipped;
}

export function decodeMercatorSurface(buffer: ArrayBuffer, offset = 0): SurfaceData {
  const surface = decodeSurface(buffer, offset, "flat");
  const { faces, coast } = surface;
  const source = surface.vertices;
  let needsClip = false;
  const projected = source.slice();

  for (let i = 1; i < source.length; i += 3) {
    needsClip ||= Math.abs(source[i]) > MERCATOR_LATITUDE_LIMIT;
    projected[i] = mercatorNorthing(source[i]);
  }
  if (!needsClip) {
    for (let i = 1; i < coast.length; i += 3) coast[i] = mercatorNorthing(coast[i]);
    return { vertices: projected, faces, coast };
  }

  const extraVertices: number[] = [];
  const clippedFaces: number[] = [];

  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i] * 3;
    const b = faces[i + 1] * 3;
    const c = faces[i + 2] * 3;
    if (Math.max(Math.abs(source[a + 1]), Math.abs(source[b + 1]), Math.abs(source[c + 1])) <= MERCATOR_LATITUDE_LIMIT) {
      clippedFaces.push(faces[i], faces[i + 1], faces[i + 2]);
      continue;
    }
    const triangle: Vertex[] = [[source[a], source[a + 1]], [source[b], source[b + 1]], [source[c], source[c + 1]]];
    const polygon = clipPolygon(clipPolygon(triangle, MERCATOR_LATITUDE_LIMIT, true), -MERCATOR_LATITUDE_LIMIT, false);
    if (polygon.length < 3) continue;
    const start = (projected.length + extraVertices.length) / 3;
    for (const [longitude, latitude] of polygon) extraVertices.push(longitude, mercatorNorthing(latitude), 0);
    for (let j = 1; j < polygon.length - 1; j++) clippedFaces.push(start, start + j, start + j + 1);
  }
  const vertices = new Float32Array(projected.length + extraVertices.length);
  vertices.set(projected);
  vertices.set(extraVertices, projected.length);

  let written = 0;
  for (let i = 0; i < coast.length; i += 6) {
    const a: Vertex = [coast[i], coast[i + 1]];
    const b: Vertex = [coast[i + 3], coast[i + 4]];
    if (Math.min(a[1], b[1]) > MERCATOR_LATITUDE_LIMIT || Math.max(a[1], b[1]) < -MERCATOR_LATITUDE_LIMIT) continue;
    const start = Math.max(-MERCATOR_LATITUDE_LIMIT, Math.min(a[1], MERCATOR_LATITUDE_LIMIT));
    const end = Math.max(-MERCATOR_LATITUDE_LIMIT, Math.min(b[1], MERCATOR_LATITUDE_LIMIT));
    coast[written++] = start === a[1] ? a[0] : longitudeAt(start, a, b);
    coast[written++] = mercatorNorthing(start);
    coast[written++] = 0;
    coast[written++] = end === b[1] ? b[0] : longitudeAt(end, a, b);
    coast[written++] = mercatorNorthing(end);
    coast[written++] = 0;
  }

  return { vertices, faces: new Uint32Array(clippedFaces), coast: coast.subarray(0, written) };
}
