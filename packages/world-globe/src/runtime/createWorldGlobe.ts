import * as THREE from "three";
import { buildWorldDataIndex } from "./data/buildWorldDataIndex.js";
import { geographicToSvg } from "./coordinates/mapProjection.js";
import { cartesianToGeographic, geographicToCartesian } from "./coordinates/geographicCoordinates.js";
import { createGeographicSphere } from "./createGeographicSphere.js";
import { createWorldGlobeTextures } from "./createWorldGlobeTextures.js";
import { createEarthSurface } from "./createEarthSurface.js";
import { createCloudLayer } from "./createCloudLayer.js";
import { createAtmosphereLayer } from "./createAtmosphereLayer.js";
import { createStarfield } from "./createStarfield.js";
import { createCountryOverlay } from "./createCountryOverlay.js";
import { createCityLayer } from "./createCityLayer.js";
import { buildCountryShapes, pickCountryAtSvgPoint } from "./picking/countryPicker.js";
import { cityIdFromInstance } from "./picking/cityPicker.js";
import { disposeWorldGlobe } from "./disposeWorldGlobe.js";
import type { GeographicCoordinate } from "../types/worldData.js";
import type { WorldGlobeCreateOptions, WorldGlobeRuntime } from "../types/worldGlobe.js";

const INITIAL_FOCUS: GeographicCoordinate = { latitude: 36.5, longitude: 127.8 };
const DEFAULT_ZOOM_LIMITS = { min: 1, max: 16 };

interface PointerState {
  x: number;
  y: number;
  startX: number;
  startY: number;
  startedAt: number;
  canPick: boolean;
}

const frontDirection = new THREE.Vector3(0, 0, 1);

const focusQuaternion = (coordinate: GeographicCoordinate) =>
  new THREE.Quaternion().setFromUnitVectors(geographicToCartesian(coordinate).normalize(), frontDirection);

export const createWorldGlobe = ({
  container,
  data,
  images,
  callbacks,
  initialFocus = INITIAL_FOCUS,
  ariaLabel = "회전하고 선택할 수 있는 세계 지구본",
  zoomLimits = DEFAULT_ZOOM_LIMITS,
}: WorldGlobeCreateOptions): WorldGlobeRuntime => {
  const { min: minZoom, max: maxZoom } = zoomLimits;
  if (!Number.isFinite(minZoom) || !Number.isFinite(maxZoom) || minZoom <= 0 || maxZoom < minZoom) {
    throw new RangeError("지구본의 최소·최대 배율을 확인해 주세요.");
  }
  const initialQuaternion = focusQuaternion(initialFocus);
  const countryShapes = buildCountryShapes(data.geometry.countries);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  if (renderer.capabilities.maxTextureSize < 1024) {
    renderer.dispose();
    throw new Error("이 기기의 WebGL 최대 텍스처 크기가 1024px 미만입니다.");
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.domElement.className = "world-globe-canvas";
  renderer.domElement.setAttribute("aria-label", ariaLabel);
  renderer.domElement.setAttribute("role", "img");
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(41, 1, 0.1, 30);
  camera.position.set(0, 0, 2.78);
  camera.zoom = minZoom;
  camera.lookAt(0, 0, 0);
  const earthGroup = new THREE.Group();
  earthGroup.name = "earthGroup";
  earthGroup.quaternion.copy(initialQuaternion);
  scene.add(earthGroup);

  const textures = createWorldGlobeTextures(images);
  textures.day.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const sphereGeometry = createGeographicSphere(128, 64);
  const sunDirectionView = new THREE.Vector3(-0.58, 0.44, 0.68).normalize();
  const earth = createEarthSurface(sphereGeometry, textures, sunDirectionView);
  const countries = createCountryOverlay(sphereGeometry, data.geometry);
  countries.updateZoom(minZoom);
  const index = buildWorldDataIndex(data);
  const allCities = [...index.citiesById.values()];
  const cities = createCityLayer(allCities);
  cities.updateMarkerScale(1 / minZoom);
  const clouds = createCloudLayer(sphereGeometry, textures, sunDirectionView);
  const atmosphere = createAtmosphereLayer(sphereGeometry, sunDirectionView);
  earthGroup.add(earth.mesh, countries.mesh, cities.mesh, clouds.mesh, atmosphere);
  scene.add(createStarfield(textures.stars));

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const pointers = new Map<number, PointerState>();
  let pinchDistance: number | null = null;
  let targetQuaternion: THREE.Quaternion | null = null;
  let verticalDrag = 0;
  let frameId = 0;
  let disposed = false;
  let previousTime = performance.now();

  function setZoom(value: number) {
    if (disposed || !Number.isFinite(value)) return;
    const zoom = THREE.MathUtils.clamp(value, minZoom, maxZoom);
    if (camera.zoom === zoom) return;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    countries.updateZoom(zoom);
    cities.updateMarkerScale(1 / zoom);
    callbacks.onZoomChanged?.(zoom);
  }

  function onWheel(event: WheelEvent) {
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? renderer.domElement.clientHeight
      : 1;
    if (event.deltaY === 0) return;
    event.preventDefault();
    const delta = THREE.MathUtils.clamp(-event.deltaY * unit * 0.0015, -1, 1);
    setZoom(camera.zoom * Math.exp(delta));
  }

  const setFocus = (coordinate: GeographicCoordinate | null | undefined) => {
    if (!coordinate) return;
    targetQuaternion = focusQuaternion(coordinate);
    verticalDrag = 0;
  };

  const resize = () => {
    const bounds = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  const updatePointerNdc = (event: PointerEvent) => {
    const bounds = renderer.domElement.getBoundingClientRect();
    pointerNdc.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
  };

  const pick = (event: PointerEvent) => {
    updatePointerNdc(event);
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointerNdc, camera);
    const earthHit = raycaster.intersectObject(earth.mesh, false)[0];
    const cityHit = raycaster.intersectObject(cities.mesh, false)[0];
    if (cityHit?.instanceId !== undefined && (!earthHit || cityHit.distance <= earthHit.distance + 0.04)) {
      const cityId = cityIdFromInstance(cities.cityIds, cityHit.instanceId);
      const city = cityId ? index.citiesById.get(cityId) : null;
      if (city) callbacks.onCitySelected(city);
      return;
    }
    if (!earthHit) return;

    const localDirection = earthGroup.worldToLocal(earthHit.point.clone()).normalize();
    const coordinate = cartesianToGeographic(localDirection);
    const geometryId = pickCountryAtSvgPoint(
      countryShapes,
      geographicToSvg(coordinate, data.geometry.contentBounds),
    );
    callbacks.onCountrySelected(geometryId ? index.countriesByGeometryId.get(geometryId) ?? null : null, coordinate);
  };

  const onPointerDown = (event: PointerEvent) => {
    renderer.domElement.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      startedAt: performance.now(),
      canPick: pointers.size === 0,
    });
    targetQuaternion = null;
    if (pointers.size > 1) {
      for (const pointer of pointers.values()) pointer.canPick = false;
      const [first, second] = [...pointers.values()];
      pinchDistance = Math.hypot(first.x - second.x, first.y - second.y);
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    if (Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > 7) pointer.canPick = false;
    const previousX = pointer.x;
    const previousY = pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;

    if (pointers.size >= 2) {
      const [first, second] = [...pointers.values()];
      const nextDistance = Math.hypot(first.x - second.x, first.y - second.y);
      if (pinchDistance && nextDistance > 0) {
        setZoom(camera.zoom * (nextDistance / pinchDistance));
      }
      pinchDistance = nextDistance;
      return;
    }

    const deltaX = (event.clientX - previousX) / camera.zoom;
    const deltaY = (event.clientY - previousY) / camera.zoom;
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), deltaX * 0.0065);
    const nextVerticalDrag = THREE.MathUtils.clamp(verticalDrag + deltaY * 0.005, -1.05, 1.05);
    const pitch = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      nextVerticalDrag - verticalDrag,
    );
    verticalDrag = nextVerticalDrag;
    earthGroup.quaternion.premultiply(yaw).premultiply(pitch).normalize();
  };

  const onPointerUp = (event: PointerEvent) => {
    const pointer = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    pinchDistance = null;
    if (!pointer?.canPick || event.type !== "pointerup") return;
    const movement = Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY);
    if (movement <= 7 && performance.now() - pointer.startedAt <= 520) pick(event);
  };

  const onContextLost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(frameId);
    callbacks.onError(new Error("WebGL context가 손실되었습니다. 화면을 다시 열어 주세요."));
  };

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointercancel", onPointerUp);
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);

  const animate = (time: number) => {
    if (disposed) return;
    const deltaSeconds = Math.min((time - previousTime) / 1000, 0.1);
    previousTime = time;
    const cloudOffset = (earth.material.uniforms.cloudOffset.value as number) + deltaSeconds * 0.0018;
    earth.material.uniforms.cloudOffset.value = cloudOffset;
    clouds.material.uniforms.cloudOffset.value = cloudOffset;
    if (targetQuaternion) {
      earthGroup.quaternion.slerp(targetQuaternion, 0.08);
      if (earthGroup.quaternion.angleTo(targetQuaternion) < 0.001) {
        earthGroup.quaternion.copy(targetQuaternion);
        targetQuaternion = null;
      }
    }
    renderer.render(scene, camera);
    frameId = requestAnimationFrame(animate);
  };
  frameId = requestAnimationFrame(animate);

  return {
    setZoom,
    updateSelection(selection) {
      if (disposed) return;
      const country = selection.selectedCountryId ? index.countriesById.get(selection.selectedCountryId) : undefined;
      countries.updateSelection(country?.geometryId ?? null);
      cities.updateSelection(selection.selectedCityId);
      setFocus(selection.focusedCoordinate);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frameId);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      disposeWorldGlobe(scene, renderer);
      renderer.domElement.remove();
    },
  };
};
