import * as THREE from "three";
import { geographicToCartesian, geographicToUv } from "./coordinates/geographicCoordinates.js";

export const createGeographicSphere = (longitudeSegments = 128, latitudeSegments = 64) => {
  if (longitudeSegments < 8 || latitudeSegments < 4) throw new RangeError("sphere segment count is too low");
  const columns = longitudeSegments + 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const tangents: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let y = 0; y <= latitudeSegments; y += 1) {
    const latitude = -90 + (180 * y) / latitudeSegments;
    for (let x = 0; x <= longitudeSegments; x += 1) {
      const longitude = -180 + (360 * x) / longitudeSegments;
      const position = geographicToCartesian({ latitude, longitude });
      const uv = geographicToUv({ latitude, longitude });
      const lon = THREE.MathUtils.degToRad(longitude);
      positions.push(position.x, position.y, position.z);
      normals.push(position.x, position.y, position.z);
      tangents.push(-Math.cos(lon), 0, -Math.sin(lon), -1);
      uvs.push(uv.u, uv.v);

      if (y === latitudeSegments || x === longitudeSegments) continue;
      const index = y * columns + x;
      const next = index + columns;
      if (y !== 0) indices.push(index, next, index + 1);
      if (y !== latitudeSegments - 1) indices.push(index + 1, next, next + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("tangent", new THREE.Float32BufferAttribute(tangents, 4));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
};
