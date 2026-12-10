import * as THREE from "three";
import { cityTileBounds, type CityPointIndex, type CityPointTarget } from "./cities";
import { fetchAsset } from "./geography";

const localTileSize = 5;
const worldDrawZoom = 6;
const horizon = 1.02;

export async function loadCityPoints(index: CityPointIndex, signal: AbortSignal) {
  const response = await fetchAsset("city-data/points.bin.gz", signal);
  const buffered = await response.arrayBuffer();
  const prefix = new Uint8Array(buffered, 0, Math.min(2, buffered.byteLength));
  const bytes = prefix[0] === 0x1f && prefix[1] === 0x8b
    ? await new Response(new Blob([buffered]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
    : buffered;
  if (bytes.byteLength !== index.count * 16) throw new Error("도시 점 데이터 크기가 일치하지 않습니다.");
  return {
    positions: new Float32Array(bytes, 0, index.count * 3),
    ids: new Uint32Array(bytes, index.count * 12, index.count),
  };
}

export function createCityPoints(
  scene: THREE.Scene,
  index: CityPointIndex,
  data: Awaited<ReturnType<typeof loadCityPoints>>,
) {
  const positions = new THREE.BufferAttribute(data.positions, 3);
  const material = new THREE.ShaderMaterial({
    uniforms: { pointSize: { value: 2 }, opacity: { value: 0.6 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float pointSize;
      void main() {
        if (dot(position, cameraPosition) <= 1.02) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        } else {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
        gl_PointSize = pointSize;
      }
    `,
    fragmentShader: `
      uniform float opacity;
      void main() {
        float radius = length(gl_PointCoord - 0.5) * 2.0;
        float alpha = (1.0 - smoothstep(0.32, 1.0, radius)) * opacity;
        gl_FragColor = vec4(0.26, 0.59, 0.77, alpha);
      }
    `,
  });
  function mesh(start: number, count: number, bounds: THREE.Sphere) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", positions);
    geometry.setDrawRange(start, count);
    geometry.boundingSphere = bounds;
    const layer = new THREE.Points(geometry, material);
    layer.frustumCulled = false;
    layer.renderOrder = 1;
    return layer;
  }

  const world = mesh(0, index.count, new THREE.Sphere(new THREE.Vector3(), 1.002));
  scene.add(world);
  const tiles = index.tiles.map(([key, start, count]) => {
    const { west, south, bounds } = cityTileBounds(key, localTileSize);
    return { west, south, bounds, start, count, points: undefined as THREE.Points | undefined };
  });
  const projection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const activeTiles = new Set<typeof tiles[number]>();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const point = new THREE.Vector3();
  let pixelRatio = 1;

  return {
    setPixelRatio(ratio: number) { pixelRatio = ratio; },
    update(camera: THREE.PerspectiveCamera, zoom: number) {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection);
      material.uniforms.pointSize.value = pixelRatio * (zoom < worldDrawZoom ? 1.6 : 2.5);
      material.uniforms.opacity.value = zoom < worldDrawZoom ? 0.54 : 0.66;
      world.visible = zoom < worldDrawZoom;
      const visible = world.visible ? [] : tiles.filter(({ bounds }) =>
        bounds.center.dot(camera.position) > 0 && frustum.intersectsSphere(bounds));
      const nextTiles = new Set(visible);
      for (const tile of activeTiles) {
        if (nextTiles.has(tile)) continue;
        tile.points?.removeFromParent();
        activeTiles.delete(tile);
      }
      for (const tile of visible) {
        if (activeTiles.has(tile)) continue;
        tile.points ??= mesh(tile.start, tile.count, tile.bounds);
        scene.add(tile.points);
        activeTiles.add(tile);
      }
    },
    pick(x: number, y: number, width: number, height: number, radius: number, camera: THREE.PerspectiveCamera) {
      pointer.set(2 * x / width - 1, 1 - 2 * y / height);
      raycaster.setFromCamera(pointer, camera);
      const worldTolerance = 2 * radius * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
        * (camera.position.length() + 1.002) / (height * camera.zoom);
      let bestDistance = radius * radius;
      let target: CityPointTarget | undefined;
      for (const tile of tiles) {
        if (tile.bounds.center.dot(camera.position) <= 0) continue;
        if (raycaster.ray.distanceSqToPoint(tile.bounds.center) > (tile.bounds.radius + worldTolerance) ** 2) continue;
        for (let i = tile.start; i < tile.start + tile.count; i++) {
          point.fromArray(data.positions, i * 3);
          if (point.dot(camera.position) <= horizon) continue;
          point.applyMatrix4(projection);
          if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1) continue;
          const dx = (point.x + 1) * width / 2 - x;
          const dy = (1 - point.y) * height / 2 - y;
          const distance = dx * dx + dy * dy;
          if (distance >= bestDistance) continue;
          bestDistance = distance;
          target = { geonameId: data.ids[i] & 0x3fffffff, group: data.ids[i] >>> 30, west: tile.west, south: tile.south };
        }
      }
      return target;
    },
    readState: () => ({
      cityPointCount: index.count,
      submittedPointCount: world.visible ? index.count : [...activeTiles].reduce((count, tile) => count + tile.count, 0),
    }),
    dispose() {
      world.removeFromParent();
      world.geometry.dispose();
      for (const tile of tiles) {
        tile.points?.removeFromParent();
        tile.points?.geometry.dispose();
      }
      material.dispose();
    },
  };
}
