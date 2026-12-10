import * as THREE from "three";
import type { GeographicCoordinate } from "../../types/worldData.js";

export const validateGeographicCoordinate = ({ latitude, longitude }: GeographicCoordinate) => {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) throw new RangeError("latitude must be between -90 and 90");
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw new RangeError("longitude must be between -180 and 180");
};

export const geographicToCartesian = (
  coordinate: GeographicCoordinate,
  radius = 1,
  altitude = 0,
) => {
  validateGeographicCoordinate(coordinate);
  const lat = THREE.MathUtils.degToRad(coordinate.latitude);
  const lon = THREE.MathUtils.degToRad(coordinate.longitude);
  const cosLat = Math.cos(lat);
  return new THREE.Vector3(
    -cosLat * Math.sin(lon),
    Math.sin(lat),
    cosLat * Math.cos(lon),
  ).multiplyScalar(radius + altitude);
};

export const cartesianToGeographic = (direction: THREE.Vector3): GeographicCoordinate => {
  const length = direction.length();
  if (!Number.isFinite(length) || length < 1e-12) throw new RangeError("direction must be finite and non-zero");
  const normalized = direction.clone().divideScalar(length);
  return {
    latitude: THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(normalized.y, -1, 1))),
    longitude: THREE.MathUtils.radToDeg(Math.atan2(-normalized.x, normalized.z)),
  };
};

export const geographicToUv = (coordinate: GeographicCoordinate) => {
  validateGeographicCoordinate(coordinate);
  return {
    u: (coordinate.longitude + 180) / 360,
    v: (coordinate.latitude + 90) / 180,
  };
};
