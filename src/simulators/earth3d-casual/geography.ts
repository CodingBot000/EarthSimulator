import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { CASUAL_DETAIL_ZOOM } from "../earth-casual/settings";
import { geographicToCartesian as importedCoordinates } from "../earth2d3d/globe/coordinates/geographicCoordinates";

// This camera looks at the globe from outside with geographic east on the right.
export function geographicToCartesian({ latitude, longitude }: { latitude: number; longitude: number }, radius = 1) {
  return importedCoordinates({ latitude, longitude: -longitude }, radius);
}

interface Region {
  id: string;
  west: number;
  south: number;
  offset: number;
  length: number;
}

export interface SurfaceData {
  vertices: Float32Array;
  faces: Uint32Array;
  coast: Float32Array;
}

const assetUrl = new URL(`${import.meta.env.BASE_URL}assets/earth3d-casual/`, document.baseURI);

export async function fetchAsset(path: string, signal: AbortSignal) {
  const response = await fetch(new URL(path, assetUrl), { signal });
  if (!response.ok) throw new Error(`지도 데이터를 읽지 못했습니다 (${response.status}).`);
  return response;
}

export async function loadGeography(signal: AbortSignal) {
  const [regions, overview] = await Promise.all([
    fetchAsset("regions.json", signal).then((r): Promise<Region[]> => r.json()),
    fetchAsset("overview.bin", signal).then((r) => r.arrayBuffer()),
  ]);
  return { regions, overview };
}

export function decodeSurface(buffer: ArrayBuffer, offset = 0, projection: "globe" | "flat" = "globe"): SurfaceData {
  const [vertexCount, faceCount, coastCount] = new Uint32Array(buffer, offset, 3);
  const coordinates = new Int32Array(buffer, offset + 12, vertexCount * 2);
  const faces = new Uint32Array(buffer, offset + 12 + coordinates.byteLength, faceCount);
  const shoreline = new Uint32Array(buffer, offset + 12 + coordinates.byteLength + faces.byteLength, coastCount);
  const vertices = new Float32Array(vertexCount * 3);
  const coast = new Float32Array(coastCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    const longitude = coordinates[2 * i] / 100000;
    const latitude = coordinates[2 * i + 1] / 100000;
    if (projection === "flat") {
      vertices[i * 3] = longitude;
      vertices[i * 3 + 1] = latitude;
    } else {
      geographicToCartesian({ longitude, latitude }, 1.0008).toArray(vertices, i * 3);
    }
  }
  const coastScale = projection === "globe" ? 1.00022 : 1;
  for (let i = 0; i < shoreline.length; i++) {
    const vertex = shoreline[i] * 3;
    for (let axis = 0; axis < 3; axis++) coast[i * 3 + axis] = vertices[vertex + axis] * coastScale;
  }
  return { vertices, faces, coast };
}

export function mergeSurfaces(surfaces: SurfaceData[]): SurfaceData {
  const vertices = new Float32Array(surfaces.reduce((sum, item) => sum + item.vertices.length, 0));
  const faces = new Uint32Array(surfaces.reduce((sum, item) => sum + item.faces.length, 0));
  const coast = new Float32Array(surfaces.reduce((sum, item) => sum + item.coast.length, 0));
  let v = 0;
  let f = 0;
  let c = 0;
  for (const surface of surfaces) {
    vertices.set(surface.vertices, v);
    for (const index of surface.faces) faces[f++] = index + v / 3;
    coast.set(surface.coast, c);
    v += surface.vertices.length;
    c += surface.coast.length;
  }
  return { vertices, faces, coast };
}

export function createGeography(
  scene: THREE.Scene,
  { regions, overview }: Awaited<ReturnType<typeof loadGeography>>,
  invalidate: () => void,
) {
  const land = new THREE.MeshBasicMaterial({ color: "#233450" });
  const shore = new LineMaterial({ color: "#6c89a3", linewidth: 1.15, alphaToCoverage: true, depthWrite: false });
  const detailed = new Map<string, ReturnType<typeof mountSurface>>();
  const fallback = new Map<string, ReturnType<typeof mountSurface>>();
  const pending = new Map<string, AbortController>();
  const failed = new Set<string>();
  const frustum = new THREE.Frustum();
  const projection = new THREE.Matrix4();
  let wanted: string[] = [];

  function mountSurface(data: SurfaceData) {
    const fill = new THREE.BufferGeometry();
    fill.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
    fill.setIndex(new THREE.BufferAttribute(data.faces, 1));
    const lines = new LineSegmentsGeometry().setPositions(data.coast);
    const group = new THREE.Group();
    group.add(new THREE.Mesh(fill, land), new LineSegments2(lines, shore));
    scene.add(group);
    return {
      group,
      dispose() {
        group.removeFromParent();
        fill.dispose();
        lines.dispose();
      },
    };
  }

  const tiles = regions.map((region) => {
    const center = geographicToCartesian({ latitude: region.south + 7.5, longitude: region.west + 7.5 });
    return { id: region.id, bound: new THREE.Sphere(center, 0.19) };
  });
  const baseSurfaces = new Map(regions.filter((region) => region.length > 0)
    .map((region) => [region.id, decodeSurface(overview, region.offset)]));
  const world = mountSurface(mergeSurfaces([...baseSurfaces.values()]));

  function requestRegion(id: string) {
    const controller = new AbortController();
    pending.set(id, controller);
    void fetchAsset(`regions/${id}.bin`, controller.signal)
      .then((response) => response.arrayBuffer())
      .then((buffer) => {
        if (controller.signal.aborted) return;
        const region = mountSurface(decodeSurface(buffer));
        region.group.visible = false;
        detailed.set(id, region);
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
    update(camera: THREE.PerspectiveCamera, zoom: number) {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection);
      wanted = zoom < CASUAL_DETAIL_ZOOM ? [] : tiles
        .filter(({ bound }) => bound.center.dot(camera.position) > 0 && frustum.intersectsSphere(bound))
        .map(({ id }) => id);
      const visible = new Set(wanted);
      for (const [id, controller] of pending) {
        if (visible.has(id)) continue;
        controller.abort();
        pending.delete(id);
      }
      for (const id of failed) if (!visible.has(id)) failed.delete(id);
      for (const id of wanted) {
        if (!detailed.has(id) && !pending.has(id) && !failed.has(id)) requestRegion(id);
      }
      world.group.visible = wanted.length === 0;
      for (const [id, region] of detailed) region.group.visible = visible.has(id);
      for (const [id, region] of fallback) {
        if (visible.has(id) && !detailed.has(id)) continue;
        region.dispose();
        fallback.delete(id);
      }
      for (const id of wanted) {
        const base = baseSurfaces.get(id);
        if (base && !detailed.has(id) && !fallback.has(id)) fallback.set(id, mountSurface(base));
      }
      // Keep nearby data during a drag and release GPU buffers from previous regions.
      for (const [id, region] of detailed) {
        if (detailed.size <= 24) break;
        if (visible.has(id)) continue;
        region.dispose();
        detailed.delete(id);
      }
      return wanted.filter((id) => detailed.has(id));
    },
    hasFailedDetail() { return wanted.some((id) => failed.has(id)); },
    retryDetail() {
      failed.clear();
      invalidate();
    },
    dispose() {
      for (const controller of pending.values()) controller.abort();
      for (const region of detailed.values()) region.dispose();
      for (const region of fallback.values()) region.dispose();
      world.dispose();
      land.dispose();
      shore.dispose();
    },
  };
}
