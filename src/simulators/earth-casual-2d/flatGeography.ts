import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { fetchAsset, mergeSurfaces, type loadGeography, type SurfaceData } from "../earth3d-casual/geography";
import { CASUAL_DETAIL_ZOOM } from "../earth-casual/settings";
import { seesWorld, tileShift, WORLD_SIZE, worldShifts, type FlatView } from "./projection";
import { decodeMercatorSurface } from "./mercatorSurface";

export function createFlatGeography(
  scene: THREE.Scene,
  { regions, overview }: Awaited<ReturnType<typeof loadGeography>>,
  invalidate: () => void,
) {
  const oceanGeometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
  const oceanMaterial = new THREE.MeshBasicMaterial({ color: "#111b2e" });
  const oceans = worldShifts.map((offset) => {
    const ocean = new THREE.Mesh(oceanGeometry, oceanMaterial);
    ocean.position.set(offset, 0, -0.2);
    scene.add(ocean);
    return ocean;
  });
  const land = new THREE.MeshBasicMaterial({ color: "#233450" });
  const shore = new LineMaterial({
    color: "#6c89a3", linewidth: 1.15, alphaToCoverage: true, depthWrite: false,
  });
  const detailed = new Map<string, ReturnType<typeof makeLayer>>();
  const fallback = new Map<string, ReturnType<typeof makeLayer>>();
  const pending = new Map<string, AbortController>();
  const failed = new Set<string>();
  let wanted: string[] = [];

  function makeLayer(data: SurfaceData, offsets: readonly number[]) {
    const fill = new THREE.BufferGeometry();
    fill.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
    fill.setIndex(new THREE.BufferAttribute(data.faces, 1));
    const lines = new LineSegmentsGeometry().setPositions(data.coast);
    const copies = offsets.map((offset) => {
      const group = new THREE.Group();
      group.position.x = offset;
      const outline = new LineSegments2(lines, shore);
      outline.position.z = 0.01;
      group.add(new THREE.Mesh(fill, land), outline);
      scene.add(group);
      return group;
    });
    return {
      copies,
      dispose() {
        for (const copy of copies) copy.removeFromParent();
        fill.dispose();
        lines.dispose();
      },
    };
  }

  const base = new Map(regions.filter((r) => r.length > 0)
    .map((r) => [r.id, decodeMercatorSurface(overview, r.offset)]));
  const world = makeLayer(mergeSurfaces([...base.values()]), worldShifts);

  function requestTile(id: string) {
    const controller = new AbortController();
    pending.set(id, controller);
    void fetchAsset(`regions/${id}.bin`, controller.signal)
      .then((response) => response.arrayBuffer())
      .then((buffer) => {
        if (controller.signal.aborted) return;
        const layer = makeLayer(decodeMercatorSurface(buffer), [0]);
        layer.copies[0].visible = false;
        detailed.set(id, layer);
        invalidate();
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        failed.add(id);
        invalidate();
      })
      .finally(() => {
        if (pending.get(id) === controller) pending.delete(id);
      });
  }

  return {
    update(view: FlatView, zoom: number) {
      const shifts = new Map<string, number>();
      if (zoom >= CASUAL_DETAIL_ZOOM) {
        for (const region of regions) {
          const shift = tileShift(view, region.west, region.south, 15);
          if (shift !== undefined) shifts.set(region.id, shift);
        }
      }
      wanted = [...shifts.keys()];
      for (const [id, controller] of pending) {
        if (shifts.has(id)) continue;
        controller.abort();
        pending.delete(id);
      }
      for (const id of failed) if (!shifts.has(id)) failed.delete(id);
      for (const id of wanted) {
        if (!detailed.has(id) && !pending.has(id) && !failed.has(id)) requestTile(id);
      }

      for (let i = 0; i < worldShifts.length; i++) {
        const visible = seesWorld(view, worldShifts[i]);
        oceans[i].visible = visible;
        world.copies[i].visible = visible && !wanted.length;
      }
      for (const [id, layer] of detailed) {
        const shift = shifts.get(id);
        layer.copies[0].visible = shift !== undefined;
        if (shift !== undefined) layer.copies[0].position.x = shift;
      }
      for (const [id, layer] of fallback) {
        const shift = shifts.get(id);
        if (shift !== undefined && !detailed.has(id)) {
          layer.copies[0].position.x = shift;
          continue;
        }
        layer.dispose();
        fallback.delete(id);
      }
      for (const [id, shift] of shifts) {
        const data = base.get(id);
        if (data && !detailed.has(id) && !fallback.has(id)) fallback.set(id, makeLayer(data, [shift]));
      }
      for (const [id, layer] of detailed) {
        if (detailed.size <= 24) break;
        if (shifts.has(id)) continue;
        layer.dispose();
        detailed.delete(id);
      }
      return wanted.filter((id) => detailed.has(id));
    },
    hasFailedDetail: () => wanted.some((id) => failed.has(id)),
    retryDetail() {
      failed.clear();
      invalidate();
    },
    dispose() {
      for (const controller of pending.values()) controller.abort();
      for (const layer of detailed.values()) layer.dispose();
      for (const layer of fallback.values()) layer.dispose();
      world.dispose();
      for (const ocean of oceans) ocean.removeFromParent();
      oceanGeometry.dispose();
      oceanMaterial.dispose();
      land.dispose();
      shore.dispose();
    },
  };
}
