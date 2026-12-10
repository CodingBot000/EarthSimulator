import type { GeographicCoordinate, WorldGeometryData } from "../../types/worldData.js";
import { validateGeographicCoordinate } from "./geographicCoordinates.js";

export interface SvgPoint { x: number; y: number }

export const geographicToSvg = (
  coordinate: GeographicCoordinate,
  bounds: WorldGeometryData["contentBounds"],
): SvgPoint => {
  validateGeographicCoordinate(coordinate);
  return {
    x: bounds.x + ((coordinate.longitude + 180) / 360) * bounds.width,
    y: bounds.y + ((90 - coordinate.latitude) / 180) * bounds.height,
  };
};

export const svgToGeographic = (
  point: SvgPoint,
  bounds: WorldGeometryData["contentBounds"],
): GeographicCoordinate => ({
  longitude: ((point.x - bounds.x) / bounds.width) * 360 - 180,
  latitude: 90 - ((point.y - bounds.y) / bounds.height) * 180,
});
