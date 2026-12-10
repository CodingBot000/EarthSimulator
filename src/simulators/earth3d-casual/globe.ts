import * as THREE from "three";
import { createGeography, geographicToCartesian, type loadGeography } from "./geography";
import { createLights } from "./lights";

const WORLD_FOCUS = { latitude: 33, longitude: 124 };
const KOREA_FOCUS = { latitude: 35.35, longitude: 128 };
const KOREA_ZOOM = 19;
const MAX_ZOOM = 24;

export function createGlobe(
  stage: HTMLElement,
  data: Awaited<ReturnType<typeof loadGeography>>,
  onStatus: (message: string, count: number) => void,
  onLost: () => void,
  onDetailError: (failed: boolean) => void,
) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const canvas = renderer.domElement;
  canvas.className = "casual-canvas";
  canvas.setAttribute("aria-label", "도시를 선택할 수 있는 3D 야간 지구본");
  stage.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 12);
  const ocean = new THREE.Mesh(
    new THREE.SphereGeometry(1, 144, 96),
    new THREE.MeshBasicMaterial({ color: "#111b2e" }),
  );
  scene.add(ocean);
  const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.022, 80, 48), new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 rimNormal;
      varying vec3 viewPosition;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        viewPosition = view.xyz;
        rimNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      varying vec3 rimNormal;
      varying vec3 viewPosition;
      void main() {
        float rim = 1.0 - abs(dot(normalize(viewPosition), normalize(rimNormal)));
        gl_FragColor = vec4(0.30, 0.52, 0.74, pow(rim, 3.6) * 0.35);
      }
    `,
    side: THREE.BackSide, transparent: true, depthWrite: false,
  }));
  scene.add(atmosphere);
  const geography = createGeography(scene, data, invalidate);
  const positions = data.cities.map((city) => geographicToCartesian(city, 1.002));
  const lights = createLights(scene, positions);
  const labels = document.createElement("div");
  labels.className = "casual-labels";
  stage.append(labels);
  const labelNodes = new Map<number, HTMLButtonElement>();
  const selectedRoutes = new Set<string>();
  const lit = new Set<number>();
  const visibleCities: { index: number; x: number; y: number }[] = [];
  const projected = new THREE.Vector3();
  let width = 1;
  let height = 1;
  let zoom = 1;
  let targetZoom = 1;
  let latitude = WORLD_FOCUS.latitude;
  let longitude = WORLD_FOCUS.longitude;
  let focus: { latitude: number; longitude: number } | undefined;
  let detail: string[] = [];
  let selected: number | undefined;
  let lastRoute: { from: string; to: string } | undefined;
  let finished = 0;
  let frame = 0;
  let disposed = false;
  let previousFrame = 0;

  function select(index: number) {
    const city = data.cities[index];
    if (selected === undefined) {
      selected = index;
      lights.setCityState(index, 2);
      onStatus(`${city.name}에서 이어갈 도시를 선택하세요.`, finished);
    } else if (selected === index) {
      lights.setCityState(index, lit.has(index) ? 1 : 0);
      selected = undefined;
      onStatus("출발 도시를 선택하세요.", finished);
    } else {
      const from = selected;
      const key = [from, index].sort((a, b) => a - b).join("-");
      selected = undefined;
      lights.setCityState(from, 1);
      lit.add(from);
      if (selectedRoutes.has(key)) {
        onStatus("이미 이어진 도시입니다. 다른 연결을 만들어 보세요.", finished);
      } else {
        selectedRoutes.add(key);
        lastRoute = { from: data.cities[from].id, to: city.id };
        lights.launch(from, index, performance.now());
        onStatus(`${data.cities[from].name} → ${city.name}에 빛을 보내는 중`, finished);
      }
    }
    invalidate();
  }

  function updateLabels() {
    visibleCities.length = 0;
    const placed: { x: number; y: number }[] = [];
    const activeLabels = new Set<number>();

    positions.forEach((position, index) => {
      if (position.dot(camera.position) < 1.02) return;
      projected.copy(position).project(camera);
      if (Math.abs(projected.x) >= 1 || Math.abs(projected.y) >= 1) return;
      const x = (projected.x + 1) * width / 2;
      const y = (1 - projected.y) * height / 2;
      visibleCities.push({ index, x, y });
      const keep = selected === index || lit.has(index);
      const city = data.cities[index];
      if (x < 12 || x > width - 75 || y < 12 || y > height - 40) return;
      if (y < 64 && x < Math.min(260, width * 0.58)) return;
      if (y < 192 && x > width - 155) return;
      if (!keep && !city.major && zoom < 6) return;
      if (!keep && zoom < 2 && position.dot(camera.position) < 2.7) return;
      if (!keep && placed.some((label) => Math.abs(x - label.x) < 72 && Math.abs(y - label.y) < 25)) return;
      activeLabels.add(index);
      placed.push({ x, y });
      let label = labelNodes.get(index);
      if (!label) {
        label = document.createElement("button");
        label.type = "button";
        label.className = "casual-city";
        label.textContent = city.name;
        label.dataset.cityIndex = String(index);
        label.addEventListener("click", (event) => {
          if (event.detail === 0) select(index);
        });
        labels.append(label);
        labelNodes.set(index, label);
      }
      label.dataset.lit = String(keep);
      label.setAttribute("aria-pressed", String(selected === index));
      label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    });

    for (const [index, label] of labelNodes) {
      if (activeLabels.has(index)) continue;
      label.remove();
      labelNodes.delete(index);
    }
  }

  function draw(now: number) {
    frame = 0;
    if (disposed) return;
    const elapsed = previousFrame ? Math.min(60, now - previousFrame) : 16;
    const amount = 1 - Math.exp(-elapsed / 61);
    const zoomAnimating = Math.abs(zoom - targetZoom) > 0.015;
    if (zoomAnimating) zoom += (targetZoom - zoom) * amount;
    else zoom = targetZoom;
    if (focus) {
      const dx = THREE.MathUtils.euclideanModulo(focus.longitude - longitude + 180, 360) - 180;
      const dy = focus.latitude - latitude;
      if (Math.abs(dx) + Math.abs(dy) < 0.025) {
        ({ latitude, longitude } = focus);
        focus = undefined;
      } else {
        latitude += dy * amount;
        longitude += dx * amount;
      }
    }
    camera.position.copy(geographicToCartesian({
      latitude: THREE.MathUtils.clamp(latitude, -89.5, 89.5),
      longitude: THREE.MathUtils.euclideanModulo(longitude + 180, 360) - 180,
    }, 3.5));
    camera.lookAt(0, 0, 0);
    camera.zoom = zoom * Math.min(1, camera.aspect * 1.23);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    atmosphere.visible = zoom < 2;
    detail = geography.update(camera, zoom);
    onDetailError(geography.hasFailedDetail());
    updateLabels();
    const flying = lights.update(now, (index) => {
      finished++;
      lit.add(index);
      lights.setCityState(index, selected === index ? 2 : 1);
      onStatus(`${data.cities[index].name}에 빛이 도착했습니다.`, finished);
    });
    renderer.render(scene, camera);
    previousFrame = zoomAnimating || focus || flying ? now : 0;
    if (previousFrame) invalidate();
  }

  function invalidate() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw);
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const ratio = Math.min(devicePixelRatio || 1, matchMedia("(pointer: coarse)").matches ? 1.75 : 2);
    renderer.setPixelRatio(ratio);
    lights.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    invalidate();
  }

  function setZoom(value: number) {
    targetZoom = THREE.MathUtils.clamp(value, 1, MAX_ZOOM);
    invalidate();
  }

  function wheel(event: WheelEvent) {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
    setZoom(targetZoom * Math.exp(THREE.MathUtils.clamp(-delta * 0.0018, -1, 1)));
  }

  const pointers = new Map<number, { x: number; y: number }>();
  let startX = 0;
  let startY = 0;
  let moved = false;
  let pinch = 0;
  let tappedLabel: number | undefined;

  function point(event: PointerEvent) {
    return { x: event.clientX, y: event.clientY };
  }

  function distance() {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function down(event: PointerEvent) {
    if (event.button !== 0) return;
    const cityIndex = (event.target as HTMLElement).dataset.cityIndex;
    if (event.target !== canvas && cityIndex === undefined) return;
    if (!pointers.size) {
      startX = event.clientX;
      startY = event.clientY;
      moved = false;
      tappedLabel = cityIndex === undefined ? undefined : Number(cityIndex);
    } else moved = true;
    pointers.set(event.pointerId, point(event));
    canvas.setPointerCapture(event.pointerId);
    if (pointers.size > 1) pinch = distance();
    focus = undefined;
  }

  function move(event: PointerEvent) {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    pointers.set(event.pointerId, point(event));
    if (pointers.size > 1) {
      const span = distance();
      if (pinch > 0 && span > 0) setZoom(targetZoom * span / pinch);
      pinch = span;
      return;
    }
    if (!moved && Math.hypot(event.clientX - startX, event.clientY - startY) < 5) return;
    moved = true;
    const sensitivity = 0.17 * 630 / (height * Math.min(1, camera.aspect * 1.23) * zoom);
    longitude -= (event.clientX - before.x) * sensitivity / Math.max(0.26, Math.cos(THREE.MathUtils.degToRad(latitude)));
    latitude = THREE.MathUtils.clamp(latitude + (event.clientY - before.y) * sensitivity, -89.5, 89.5);
    invalidate();
  }

  function up(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;
    pinch = 0;
    if (event.type !== "pointerup" || pointers.size || moved) return;
    if (tappedLabel !== undefined) {
      select(tappedLabel);
      return;
    }
    const bounds = canvas.getBoundingClientRect();
    let nearest: number | undefined;
    let threshold = event.pointerType === "touch" ? 21 : 15;
    for (const { index, x, y } of visibleCities) {
      const d = Math.hypot(event.clientX - bounds.x - x, event.clientY - bounds.y - y);
      if (d >= threshold) continue;
      nearest = index;
      threshold = d;
    }
    if (nearest !== undefined) select(nearest);
  }

  function lost(event: Event) {
    event.preventDefault();
    onLost();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  stage.addEventListener("wheel", wheel, { passive: false });
  stage.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("lostpointercapture", up);
  canvas.addEventListener("webglcontextlost", lost);
  resize();

  return {
    zoomBy(multiplier: number) { setZoom(targetZoom * multiplier); },
    showRegion() { focus = KOREA_FOCUS; setZoom(KOREA_ZOOM); },
    showWorld() { focus = WORLD_FOCUS; setZoom(1); },
    retryDetail: geography.retryDetail,
    readState: () => ({
      zoom, latitude, longitude, detail,
      selected: selected === undefined ? null : data.cities[selected].id,
      lastRoute, finished, active: selectedRoutes.size - finished,
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      visibleCities: visibleCities.map(({ index, x, y }) => ({ id: data.cities[index].id, x, y })),
    }),
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      stage.removeEventListener("wheel", wheel);
      stage.removeEventListener("pointerdown", down);
      geography.dispose();
      lights.dispose();
      ocean.geometry.dispose();
      ocean.material.dispose();
      atmosphere.geometry.dispose();
      atmosphere.material.dispose();
      canvas.removeEventListener("webglcontextlost", lost);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      labels.remove();
    },
  };
}
