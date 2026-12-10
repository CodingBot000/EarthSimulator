import * as THREE from "three";
import { createGeography, geographicToCartesian, type loadGeography } from "./geography";
import { cityDescription, cityLevelAtZoom, createCityCatalog, isCityLevelVisible, type City, type loadCityIndex } from "./cities";
import { createCityPoints, type loadCityPoints } from "./cityPoints";
import { createLights } from "./lights";
import { createCityPicker } from "../earth-casual/cityPicker";
import { createConnections } from "../earth-casual/connections";
import { createCityLabels, type ScreenCity } from "../earth-casual/labels";
import { CASUAL_KOREA_FOCUS, CASUAL_MAX_ZOOM, CASUAL_REGION_ZOOM } from "../earth-casual/settings";

const WORLD_FOCUS = { latitude: 33, longitude: 124 };

export function createGlobe(
  stage: HTMLElement,
  data: Awaited<ReturnType<typeof loadGeography>>,
  cityIndex: Awaited<ReturnType<typeof loadCityIndex>>,
  pointData: Awaited<ReturnType<typeof loadCityPoints>>,
  onStatus: (message: string, count: number, city?: City) => void,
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
  const catalog = createCityCatalog(cityIndex, invalidate);
  const cityPoints = createCityPoints(scene, cityIndex.points, pointData);
  const lights = createLights(scene);
  const connections = createConnections(
    (from, to, now, arrival) => lights.launch(from.position, to.position, now, arrival), onStatus, invalidate,
  );
  const labels = createCityLabels(stage, (city) => connections.queueSelection(Promise.resolve(city)));
  const picker = createCityPicker(stage, catalog.resolve, connections.queueSelection, (city) => cityDescription(city, cityIndex));
  const visibleCities: ScreenCity[] = [];
  let candidateCount = 0;
  const projected = new THREE.Vector3();
  let width = 1;
  let height = 1;
  let zoom = 1;
  let targetZoom = 1;
  let latitude = WORLD_FOCUS.latitude;
  let longitude = WORLD_FOCUS.longitude;
  let focus: { latitude: number; longitude: number } | undefined;
  let detail: string[] = [];
  let frame = 0;
  let disposed = false;
  let previousFrame = 0;

  function updateCities() {
    visibleCities.length = 0;
    const level = cityLevelAtZoom(zoom);
    const candidates = catalog.update(camera, level);
    candidateCount = candidates.length;
    const { selected, lit } = connections;

    function show(city: City, strength: number) {
      if (!isCityLevelVisible(city.level, level)) return;
      const facing = city.position.dot(camera.position);
      if (facing < 1.02) return;
      projected.copy(city.position).project(camera);
      if (Math.abs(projected.x) >= 1 || Math.abs(projected.y) >= 1) return;
      const x = (projected.x + 1) * width / 2;
      const y = (1 - projected.y) * height / 2;
      visibleCities.push({ city, x, y, strength, labelHidden: !strength && zoom < 2 && facing < 2.7 });
    }

    if (selected) show(selected, 2);
    for (const city of lit.values()) if (city.id !== selected?.id) show(city, 1);
    const ordered = level === "1"
      ? candidates.filter((city) => city.position.dot(camera.position) >= 1.02)
        .sort((a, b) => b.position.dot(camera.position) - a.position.dot(camera.position))
      : candidates;
    for (const city of ordered) {
      if (city.id !== selected?.id && !lit.has(city.id)) show(city, 0);
    }
    labels.update(visibleCities, width, height, Boolean(selected || lit.size));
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
    const flying = lights.update(now);
    cityPoints.update(camera, zoom);
    updateCities();
    lights.showCities(connections.selected, connections.lit);
    onDetailError(geography.hasFailedDetail() || catalog.hasFailedDetail());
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
    cityPoints.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    invalidate();
  }

  function setZoom(value: number) {
    targetZoom = THREE.MathUtils.clamp(value, 1, CASUAL_MAX_ZOOM);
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
  let tappedLabel: City | undefined;

  function point(event: PointerEvent) {
    return { x: event.clientX, y: event.clientY };
  }

  function distance() {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function down(event: PointerEvent) {
    if (event.button !== 0) return;
    const cityId = (event.target as HTMLElement).dataset.cityId;
    if (event.target !== canvas && cityId === undefined) return;
    if (!pointers.size) {
      startX = event.clientX;
      startY = event.clientY;
      moved = false;
      tappedLabel = visibleCities.find(({ city }) => city.id === cityId)?.city;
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
    if (tappedLabel) {
      connections.queueSelection(Promise.resolve(tappedLabel));
      return;
    }
    const bounds = canvas.getBoundingClientRect();
    picker.pick(cityPoints.pick(
      event.clientX - bounds.x, event.clientY - bounds.y, width, height,
      event.pointerType === "touch" ? 21 : 15, camera,
    ));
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
    showRegion() { focus = CASUAL_KOREA_FOCUS; setZoom(CASUAL_REGION_ZOOM); },
    showWorld() { focus = WORLD_FOCUS; setZoom(1); },
    retryDetail() {
      geography.retryDetail();
      catalog.retryDetail();
    },
    readState: () => ({
      zoom, latitude, longitude, detail,
      ...connections.readState(),
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      candidateCount, cityLevel: cityLevelAtZoom(zoom), ...cityPoints.readState(),
      labels: labels.readState(),
      visibleCities: visibleCities.map(({ city, x, y }) => ({ id: city.id, name: city.name, level: city.level, x, y })),
    }),
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      stage.removeEventListener("wheel", wheel);
      stage.removeEventListener("pointerdown", down);
      geography.dispose();
      catalog.dispose();
      cityPoints.dispose();
      lights.dispose();
      ocean.geometry.dispose();
      ocean.material.dispose();
      atmosphere.geometry.dispose();
      atmosphere.material.dispose();
      canvas.removeEventListener("webglcontextlost", lost);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      labels.dispose();
      picker.dispose();
      connections.dispose();
    },
  };
}
