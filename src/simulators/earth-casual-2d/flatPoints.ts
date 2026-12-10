import * as THREE from "three";
import { createCityDotMaterial, styleCityDots } from "../earth-casual/dotMaterial";
import { CASUAL_DETAIL_ZOOM } from "../earth-casual/settings";
import type { CityPointHit, CityPointIndex } from "../earth3d-casual/cities";
import type { loadCityPoints } from "../earth3d-casual/cityPoints";
import { longitudeNear, mercatorNorthing, seesWorld, tileShift, WORLD_HALF, worldShifts, type FlatView } from "./projection";

export function createFlatPoints(
  scene: THREE.Scene, index: CityPointIndex, data: Awaited<ReturnType<typeof loadCityPoints>>,
) {
  const flat = new Float32Array(data.positions.length);
  let bottom = WORLD_HALF;
  let top = -WORLD_HALF;
  const tiles = index.tiles.map(([key, start, count]) => {
    const [west, south] = key.split("_").map(Number);
    for (let index = start; index < start + count; index++) {
      const offset = index * 3;
      const [x, y, z] = [data.positions[offset], data.positions[offset + 1], data.positions[offset + 2]];
      flat[offset] = longitudeNear(THREE.MathUtils.radToDeg(Math.atan2(x, z)), west + 2.5);
      flat[offset + 1] = mercatorNorthing(THREE.MathUtils.radToDeg(Math.atan2(y, Math.hypot(x, z))));
      flat[offset + 2] = 0.1;
      bottom = Math.min(bottom, flat[offset + 1]);
      top = Math.max(top, flat[offset + 1]);
    }
    return { west, south, bottom: mercatorNorthing(south), top: mercatorNorthing(south + 5),
      start, count, points: undefined as THREE.Points | undefined };
  });
  const positions = new THREE.BufferAttribute(flat, 3);
  const material = createCityDotMaterial(false);

  function batch(start: number, count: number) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", positions);
    geometry.setDrawRange(start, count);
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 1;
    return points;
  }

  const world = batch(0, index.count);
  const worlds = [world, world.clone(), world.clone()];
  for (let i = 0; i < worlds.length; i++) {
    worlds[i].position.x = worldShifts[i];
    scene.add(worlds[i]);
  }
  const active = new Set<typeof tiles[number]>();
  let pixelRatio = 1;
  let submitted = index.count;

  return {
    bounds: { bottom, top },
    setPixelRatio(ratio: number) { pixelRatio = ratio; },
    update(view: FlatView, zoom: number) {
      styleCityDots(material, pixelRatio, zoom);
      submitted = 0;
      for (let i = 0; i < worlds.length; i++) {
        worlds[i].visible = zoom < CASUAL_DETAIL_ZOOM && seesWorld(view, worldShifts[i]);
        if (worlds[i].visible) submitted += index.count;
      }
      const next = new Set<typeof tiles[number]>();
      if (zoom >= CASUAL_DETAIL_ZOOM) {
        for (const tile of tiles) {
          const shift = tileShift(view, tile.west, tile.south, 5);
          if (shift === undefined) continue;
          next.add(tile);
          tile.points ??= batch(tile.start, tile.count);
          tile.points.position.x = shift;
          if (!active.has(tile)) scene.add(tile.points);
          submitted += tile.count;
        }
      }
      for (const tile of active) if (!next.has(tile)) tile.points?.removeFromParent();
      active.clear();
      for (const tile of next) active.add(tile);
    },
    pick(view: FlatView, x: number, y: number, radius: number) {
      const lon = view.longitude + (x - view.width / 2) / view.scale;
      const northing = view.northing - (y - view.height / 2) / view.scale;
      if (lon < view.left || lon > view.right || Math.abs(northing) > WORLD_HALF) return [];
      const limit = radius / view.scale;
      const limitSquared = limit * limit;
      const hits: CityPointHit[] = [];
      for (const tile of tiles) {
        if (northing + limit < tile.bottom || northing - limit > tile.top) continue;
        const center = tile.west + 2.5;
        const near = longitudeNear(center, lon) - center;
        if (lon + limit < tile.west + near || lon - limit > tile.west + near + 5) continue;
        for (let i = tile.start; i < tile.start + tile.count; i++) {
          const dx = flat[i * 3] + near - lon;
          const dy = flat[i * 3 + 1] - northing;
          const distanceSquared = dx * dx + dy * dy;
          if (distanceSquared >= limitSquared) continue;
          hits.push({ geonameId: data.ids[i] & 0x3fffffff, group: data.ids[i] >>> 30,
            west: tile.west, south: tile.south, distanceSquared });
        }
      }
      return hits;
    },
    readState: () => ({ cityPointCount: index.count, submittedPointCount: submitted }),
    dispose() {
      for (const layer of worlds) layer.removeFromParent();
      world.geometry.dispose();
      for (const tile of tiles) {
        tile.points?.removeFromParent();
        tile.points?.geometry.dispose();
      }
      material.dispose();
    },
  };
}
