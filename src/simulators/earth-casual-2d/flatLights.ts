import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { City } from "../earth3d-casual/cities";
import { createLightPointMaterial } from "../earth3d-casual/lights";
import { longitudeNear, mercatorNorthing, worldShifts } from "./projection";

function routePoints(from: City, to: City) {
  const start = from.position.clone().normalize();
  const end = to.position.clone().normalize();
  const angle = start.angleTo(end);
  const rotation = new THREE.Quaternion().setFromUnitVectors(start, end);
  const identity = new THREE.Quaternion();
  const sample = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const steps = Math.max(12, Math.ceil(angle * 100));
  const route = new Float32Array((steps + 1) * 3);
  let previousLongitude = from.longitude;
  for (let step = 0; step <= steps; step++) {
    sample.slerpQuaternions(identity, rotation, step / steps);
    position.copy(start).applyQuaternion(sample);
    const sourceLongitude = step === 0 ? from.longitude
      : step === steps ? to.longitude : THREE.MathUtils.radToDeg(Math.atan2(position.x, position.z));
    const longitude = longitudeNear(sourceLongitude, previousLongitude);
    const latitude = step === 0 ? from.latitude
      : step === steps ? to.latitude : THREE.MathUtils.radToDeg(Math.atan2(position.y, Math.hypot(position.x, position.z)));
    route.set([longitude, mercatorNorthing(latitude), 0.4], step * 3);
    previousLongitude = longitude;
  }
  return { route, steps, duration: 1250 + Math.min(angle * 850, 1150) };
}

export function createFlatLights(scene: THREE.Scene) {
  const material = createLightPointMaterial();
  const lineMaterial = new LineMaterial({
    color: "#ffc46b", linewidth: 1.55, transparent: true, opacity: 0.65, depthWrite: false,
  });
  const lineGeometry = new LineSegmentsGeometry();
  const paths = worldShifts.map((offset) => {
    const line = new LineSegments2(lineGeometry, lineMaterial);
    line.position.x = offset;
    line.visible = false;
    scene.add(line);
    return line;
  });
  const mirrors = (geometry: THREE.BufferGeometry, order: number) => worldShifts.map((offset) => {
    const points = new THREE.Points(geometry, material);
    points.position.x = offset;
    points.frustumCulled = false;
    points.renderOrder = order;
    scene.add(points);
    return points;
  });
  const markers = mirrors(new THREE.BufferGeometry(), 3);
  const finished: number[] = [];
  const flights: (ReturnType<typeof routePoints> & {
    from: number;
    onArrival(): void;
    trail: THREE.Points[];
  })[] = [];
  let previousSelected: City | undefined;
  let previousLitCount = -1;

  return {
    setPixelRatio(ratio: number) { material.uniforms.pixelRatio.value = ratio; },
    showCities(selected: City | undefined, lit: ReadonlyMap<string, City>) {
      if (selected === previousSelected && lit.size === previousLitCount) return;
      previousSelected = selected;
      previousLitCount = lit.size;
      const cities = [...lit.values()].filter((city) => city.id !== selected?.id);
      if (selected) cities.push(selected);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(
        cities.flatMap(({ longitude, latitude }) => [longitude, mercatorNorthing(latitude), 0.4]), 3,
      ));
      geometry.setAttribute("sparkle", new THREE.Float32BufferAttribute(cities.map((city) => city === selected ? 2 : 1), 1));
      markers[0].geometry.dispose();
      for (const marker of markers) marker.geometry = geometry;
    },
    launch(from: City, to: City, now: number, onArrival: () => void) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geometry.setAttribute("sparkle", new THREE.Float32BufferAttribute([1.6, 1, 0.85, 0.7, 0.55, 0.4, 0.28, 0.18, 0.08], 1));
      flights.push({ ...routePoints(from, to), from: now, onArrival, trail: mirrors(geometry, 4) });
    },
    update(now: number) {
      let changed = false;
      for (let i = flights.length - 1; i >= 0; i--) {
        const { route, steps, from, duration, onArrival, trail } = flights[i];
        const progress = Math.max(0, (now - from) / duration);
        if (progress >= 1) {
          for (let step = 0; step < steps; step++) {
            finished.push(...route.subarray(step * 3, step * 3 + 6));
          }
          for (const layer of trail) layer.removeFromParent();
          trail[0].geometry.dispose();
          flights.splice(i, 1);
          onArrival();
          changed = true;
          continue;
        }
        const geometry = trail[0].geometry;
        const points = geometry.getAttribute("position") as THREE.BufferAttribute;
        const count = Math.min(points.count, 1 + Math.floor(progress / 0.017));
        geometry.setDrawRange(0, count);
        for (let j = 0; j < count; j++) {
          const sample = Math.max(0, (progress - j * 0.017) * steps);
          const first = Math.floor(sample) * 3;
          const fraction = sample % 1;
          points.setXYZ(j, THREE.MathUtils.lerp(route[first], route[first + 3], fraction),
            THREE.MathUtils.lerp(route[first + 1], route[first + 4], fraction), 0.4);
        }
        points.needsUpdate = true;
      }
      if (changed) {
        paths[0].geometry.dispose();
        const geometry = new LineSegmentsGeometry().setPositions(finished);
        for (const path of paths) {
          path.geometry = geometry;
          path.visible = true;
        }
      }
      return flights.length > 0;
    },
    dispose() {
      for (const flight of flights) {
        for (const layer of flight.trail) layer.removeFromParent();
        flight.trail[0].geometry.dispose();
      }
      for (const layer of [...markers, ...paths]) layer.removeFromParent();
      markers[0].geometry.dispose();
      paths[0].geometry.dispose();
      lineMaterial.dispose();
      material.dispose();
    },
  };
}
