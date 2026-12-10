import * as THREE from "three";
import { cityDescription, cityLevelAtZoom, createCityCatalog, isCityLevelVisible, type City, type loadCityIndex } from "../earth3d-casual/cities";
import type { loadCityPoints } from "../earth3d-casual/cityPoints";
import type { loadGeography } from "../earth3d-casual/geography";
import { createCityPicker } from "../earth-casual/cityPicker";
import { createConnections } from "../earth-casual/connections";
import { createCityLabels, type ScreenCity } from "../earth-casual/labels";
import { CASUAL_KOREA_FOCUS, CASUAL_MAX_ZOOM, CASUAL_REGION_ZOOM } from "../earth-casual/settings";
import { createFlatGeography } from "./flatGeography";
import { createFlatLights } from "./flatLights";
import { createFlatPoints } from "./flatPoints";
import { flatView, longitudeNear, mapScale, mercatorLatitude, mercatorNorthing, tileShift, WORLD_HALF, worldCenterNorthing } from "./projection";

interface ProjectedCoordinate { longitude: number; northing: number }
interface Pointer { x: number; y: number }
interface ZoomAnchor extends ProjectedCoordinate, Pointer {}

export function createFlatMap(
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
  canvas.setAttribute("aria-label", "도시를 선택할 수 있는 2D 야간 세계지도");
  stage.prepend(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-WORLD_HALF, WORLD_HALF, WORLD_HALF, -WORLD_HALF, 0.1, 8);
  const geography = createFlatGeography(scene, data, invalidate);
  const cityPoints = createFlatPoints(scene, cityIndex.points, pointData);
  const catalog = createCityCatalog(cityIndex, invalidate);
  const lights = createFlatLights(scene);
  const connections = createConnections(lights.launch, onStatus, invalidate);
  const labels = createCityLabels(stage, (city) => connections.queueSelection(Promise.resolve(city)));
  const picker = createCityPicker(stage, catalog.resolve, connections.queueSelection, (city) => cityDescription(city, cityIndex));
  const visibleCities: ScreenCity[] = [];

  let width = 1;
  let height = 1;
  let zoom = 1;
  let targetZoom = 1;
  let northing = 0;
  let longitude = 0;
  let view = flatView(longitude, northing, width, height, zoom, cityPoints.bounds);
  let destination: ProjectedCoordinate | undefined;
  let anchor: ZoomAnchor | undefined;
  let detail: string[] = [];
  let frame = 0;
  let previousFrame = 0;
  let disposed = false;

  function projectCities() {
    visibleCities.length = 0;
    const level = cityLevelAtZoom(zoom);
    const candidates = catalog.updateForRegion(level, ({ west, south, size }) => tileShift(view, west, south, size) !== undefined);
    const { selected, lit } = connections;

    function add(city: City, strength: number) {
      if (!isCityLevelVisible(city.level, level)) return;
      const cityLongitude = longitudeNear(city.longitude, view.longitude);
      const cityNorthing = mercatorNorthing(city.latitude);
      if (cityLongitude < view.left || cityLongitude > view.right
        || cityNorthing < view.bottom || cityNorthing > view.top) return;
      const x = width / 2 + (cityLongitude - view.longitude) * view.scale;
      const y = height / 2 - (cityNorthing - view.northing) * view.scale;
      visibleCities.push({ city, x, y, strength });
    }

    if (selected) add(selected, 2);
    for (const city of lit.values()) if (city.id !== selected?.id) add(city, 1);
    for (const city of candidates) {
      if (city.id !== selected?.id && !lit.has(city.id)) add(city, 0);
    }
    labels.update(visibleCities, width, height, Boolean(selected || lit.size));
  }

  function draw(now: number) {
    frame = 0;
    if (disposed) return;
    const elapsed = previousFrame ? Math.min(60, now - previousFrame) : 16;
    const amount = 1 - Math.exp(-elapsed / 61);
    const zooming = Math.abs(zoom - targetZoom) > 0.015;
    zoom = zooming ? zoom + (targetZoom - zoom) * amount : targetZoom;
    if (anchor) {
      const scale = mapScale(width, height, zoom, cityPoints.bounds);
      longitude = anchor.longitude - (anchor.x - width / 2) / scale;
      northing = anchor.northing + (anchor.y - height / 2) / scale;
      if (!zooming) anchor = undefined;
    } else if (destination) {
      const dx = longitudeNear(destination.longitude, longitude) - longitude;
      const dy = destination.northing - northing;
      if (Math.abs(dx) + Math.abs(dy) < 0.025) {
        ({ longitude, northing } = destination);
        destination = undefined;
      } else {
        longitude += dx * amount;
        northing += dy * amount;
      }
    }
    view = flatView(longitude, northing, width, height, zoom, cityPoints.bounds);
    ({ longitude, northing } = view);
    camera.position.set(longitude, northing, 4);
    camera.left = view.left - longitude;
    camera.right = view.right - longitude;
    camera.bottom = view.bottom - northing;
    camera.top = view.top - northing;
    camera.updateProjectionMatrix();

    detail = geography.update(view, zoom);
    const flying = lights.update(now);
    cityPoints.update(view, zoom);
    projectCities();
    lights.showCities(connections.selected, connections.lit);
    onDetailError(geography.hasFailedDetail() || catalog.hasFailedDetail());
    renderer.setViewport((width - view.mapWidth) / 2, 0, view.mapWidth, height);
    renderer.render(scene, camera);
    previousFrame = zooming || destination || flying ? now : 0;
    if (previousFrame) invalidate();
  }

  function invalidate() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw);
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    if (zoom === 1 && targetZoom === 1) northing = worldCenterNorthing(width, height, cityPoints.bounds);
    const ratio = Math.min(devicePixelRatio || 1, matchMedia("(pointer: coarse)").matches ? 1.75 : 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    cityPoints.setPixelRatio(ratio);
    lights.setPixelRatio(ratio);
    anchor = undefined;
    invalidate();
  }

  function setZoom(value: number) {
    targetZoom = THREE.MathUtils.clamp(value, 1, CASUAL_MAX_ZOOM);
    invalidate();
  }

  function mapCoordinate({ x, y }: Pointer) {
    return {
      longitude: view.longitude + (x - width / 2) / view.scale,
      northing: view.northing - (y - height / 2) / view.scale,
    };
  }

  function pointerPosition(event: PointerEvent | WheelEvent) {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.x, y: event.clientY - bounds.y };
  }

  function wheel(event: WheelEvent) {
    event.preventDefault();
    const point = pointerPosition(event);
    destination = undefined;
    anchor = { ...point, ...mapCoordinate(point) };
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
    setZoom(targetZoom * Math.exp(THREE.MathUtils.clamp(-delta * 0.0018, -1, 1)));
  }

  const pointers = new Map<number, Pointer>();
  let start: Pointer | undefined;
  let moved = false;
  let tappedLabel: City | undefined;
  let pinch: { distance: number; fixed: ProjectedCoordinate } | undefined;

  function midpoint() {
    const [a, b] = pointers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  function down(event: PointerEvent) {
    if (event.button !== 0) return;
    const cityId = (event.target as HTMLElement).dataset.cityId;
    if (event.target !== canvas && cityId === undefined) return;
    const pointer = pointerPosition(event);
    if (!pointers.size) {
      start = pointer;
      moved = false;
      tappedLabel = cityId === undefined ? undefined : visibleCities.find(({ city }) => city.id === cityId)?.city;
    } else moved = true;
    pointers.set(event.pointerId, pointer);
    canvas.setPointerCapture(event.pointerId);
    destination = undefined;
    anchor = undefined;
    if (pointers.size === 2) {
      const point = midpoint();
      pinch = { distance: point.distance, fixed: mapCoordinate(point) };
    }
  }

  function move(event: PointerEvent) {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const current = pointerPosition(event);
    pointers.set(event.pointerId, current);
    if (pointers.size > 1 && pinch) {
      const point = midpoint();
      if (pinch.distance > 0 && point.distance > 0) {
        anchor = { ...pinch.fixed, x: point.x, y: point.y };
        setZoom(targetZoom * point.distance / pinch.distance);
      }
      pinch.distance = point.distance;
      return;
    }
    if (!moved && start && Math.hypot(current.x - start.x, current.y - start.y) < 5) return;
    moved = true;
    anchor = undefined;
    longitude = longitudeNear(longitude - (current.x - previous.x) / view.scale, 0);
    northing += (current.y - previous.y) / view.scale;
    invalidate();
  }

  function up(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size >= 2) {
      const point = midpoint();
      pinch = { distance: point.distance, fixed: mapCoordinate(point) };
    } else pinch = undefined;
    if (event.type !== "pointerup" || pointers.size || moved) return;
    if (tappedLabel) {
      connections.queueSelection(Promise.resolve(tappedLabel));
      return;
    }
    const { x, y } = pointerPosition(event);
    picker.pick(cityPoints.pick(view, x, y, event.pointerType === "touch" ? 21 : 15));
  }

  function contextLost(event: Event) {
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
  canvas.addEventListener("webglcontextlost", contextLost);
  resize();

  function goTo(coordinate: ProjectedCoordinate, target: number) {
    destination = coordinate;
    anchor = undefined;
    setZoom(target);
  }

  return {
    zoomBy(multiplier: number) { setZoom(targetZoom * multiplier); },
    showRegion() {
      goTo({ longitude: CASUAL_KOREA_FOCUS.longitude, northing: mercatorNorthing(CASUAL_KOREA_FOCUS.latitude) }, CASUAL_REGION_ZOOM);
    },
    showWorld() { goTo({ longitude: 0, northing: worldCenterNorthing(width, height, cityPoints.bounds) }, 1); },
    retryDetail() {
      geography.retryDetail();
      catalog.retryDetail();
    },
    readState: () => ({
      zoom, latitude: mercatorLatitude(northing), longitude, scale: view.scale, detail,
      ...connections.readState(), ...cityPoints.readState(),
      drawCalls: renderer.info.render.calls,
      cityLevel: cityLevelAtZoom(zoom),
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
      labels.dispose();
      picker.dispose();
      connections.dispose();
      canvas.removeEventListener("webglcontextlost", contextLost);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
