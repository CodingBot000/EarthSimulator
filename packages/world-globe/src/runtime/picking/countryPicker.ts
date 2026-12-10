import type { CountryGeometryData } from "../../types/worldData.js";
import type { SvgPoint } from "../coordinates/mapProjection.js";

export type SvgRing = SvgPoint[];

export interface CountryShape {
  id: string;
  path: string;
  rings: SvgRing[];
}

const numberPattern = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;

const skipSeparators = (path: string, start: number) => {
  let index = start;
  while (index < path.length && (path[index] === "," || /\s/.test(path[index]))) index += 1;
  return index;
};

const readNumber = (path: string, start: number) => {
  const index = skipSeparators(path, start);
  numberPattern.lastIndex = index;
  const match = numberPattern.exec(path);
  if (!match) throw new Error(`Invalid SVG coordinate at ${index}`);
  return { value: Number(match[0]), index: numberPattern.lastIndex };
};

export const parseCountryPath = (path: string): SvgRing[] => {
  const rings: SvgRing[] = [];
  let ring: SvgRing | null = null;
  let mode: "M" | "L" | null = null;
  let index = 0;

  while (index < path.length) {
    index = skipSeparators(path, index);
    if (index >= path.length) break;
    const command = path[index];
    if (/[A-Za-z]/.test(command)) {
      index += 1;
      if (command === "Z") {
        if (!ring || ring.length < 3) throw new Error("Z requires at least three points");
        rings.push(ring);
        ring = null;
        mode = null;
        continue;
      }
      if (command !== "M" && command !== "L") throw new Error(`Unsupported SVG command ${command}`);
      if (command === "M") {
        if (ring) throw new Error("Unclosed ring before M");
        ring = [];
      } else if (!ring) {
        throw new Error("L before M");
      }
      mode = command;
    }

    if (!mode || !ring) throw new Error(`Coordinate without M/L at ${index}`);
    const x = readNumber(path, index);
    const y = readNumber(path, x.index);
    ring.push({ x: x.value, y: y.value });
    index = y.index;
    mode = "L";
  }

  if (ring) throw new Error("Unclosed ring at end of path");
  if (rings.length === 0) throw new Error("No rings in country path");
  return rings;
};

export const buildCountryShapes = (countries: CountryGeometryData[]): CountryShape[] =>
  countries.map((country) => ({ id: country.id, path: country.path, rings: parseCountryPath(country.path) }));

const pointOnSegment = (point: SvgPoint, start: SvgPoint, end: SvgPoint, tolerance = 1e-6) => {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
  const offsetX = point.x - start.x - t * dx;
  const offsetY = point.y - start.y - t * dy;
  return offsetX * offsetX + offsetY * offsetY <= tolerance * tolerance;
};

export const isPointInCountryShape = (shape: CountryShape, point: SvgPoint) => {
  let winding = 0;
  for (const ring of shape.rings) {
    for (let index = 0; index < ring.length; index += 1) {
      const start = ring[index];
      const end = ring[(index + 1) % ring.length];
      if (pointOnSegment(point, start, end)) return true;
      const cross = (end.x - start.x) * (point.y - start.y) - (point.x - start.x) * (end.y - start.y);
      if (start.y <= point.y && end.y > point.y && cross > 0) winding += 1;
      else if (start.y > point.y && end.y <= point.y && cross < 0) winding -= 1;
    }
  }
  return winding !== 0;
};

export const pickCountryAtSvgPoint = (shapes: CountryShape[], point: SvgPoint) =>
  shapes
    .filter((shape) => isPointInCountryShape(shape, point))
    .sort((left, right) => left.id.localeCompare(right.id))[0]?.id ?? null;
