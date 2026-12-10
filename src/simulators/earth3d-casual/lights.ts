import * as THREE from "three";
import type { City } from "./cities";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

export function createLightPointMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { pixelRatio: { value: 1 } },
    vertexShader: `
      attribute float sparkle;
      varying float strength;
      uniform float pixelRatio;
      void main() {
        strength = sparkle;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = pixelRatio * (10.0 + strength * 9.0);
      }
    `,
    fragmentShader: `
      varying float strength;
      void main() {
        float radius = length(gl_PointCoord - 0.5) * 2.0;
        float core = 1.0 - smoothstep(0.22, 0.37, radius);
        float halo = pow(max(0.0, 1.0 - radius), 2.5);
        float ring = strength == 2.0 ? 1.0 - smoothstep(0.04, 0.12, abs(radius - 0.64)) : 0.0;
        vec3 base = mix(vec3(0.43, 0.65, 0.79), vec3(1.0, 0.75, 0.40), min(strength, 1.0));
        vec3 color = mix(base, vec3(1.0, 0.96, 0.82), core * min(strength, 1.0));
        gl_FragColor = vec4(color, max(core * (0.79 + min(strength, 1.0) * 0.21),
                                      max(halo * 0.55, ring * 0.75)));
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

export function createLights(scene: THREE.Scene) {
  const material = createLightPointMaterial();
  const points = new THREE.Points(new THREE.BufferGeometry(), material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  scene.add(points);
  const pathMaterial = new LineMaterial({ color: "#ffc46b", linewidth: 1.55, transparent: true, opacity: 0.65, depthWrite: false });
  const paths = new LineSegments2(new LineSegmentsGeometry(), pathMaterial);
  paths.visible = false;
  scene.add(paths);
  const finished: number[] = [];
  const orbit = new THREE.Quaternion();
  const identity = new THREE.Quaternion();
  const position = new THREE.Vector3();
  let lastSelected: City | undefined;
  let lastLitCount = -1;
  const flights: {
    onArrival(): void;
    start: number;
    duration: number;
    positions: number[];
    trail: THREE.Points;
    launch: THREE.Vector3;
    rotation: THREE.Quaternion;
    lift: number;
  }[] = [];

  function pointOnPath(start: THREE.Vector3, rotation: THREE.Quaternion, lift: number, t: number) {
    orbit.slerpQuaternions(identity, rotation, t);
    return position.copy(start).applyQuaternion(orbit).multiplyScalar(1.002 + Math.sin(t * Math.PI) * lift);
  }

  return {
    setPixelRatio(ratio: number) { material.uniforms.pixelRatio.value = ratio; },
    showCities(selected: City | undefined, lit: ReadonlyMap<string, City>) {
      if (selected === lastSelected && lit.size === lastLitCount) return;
      lastSelected = selected;
      lastLitCount = lit.size;
      const cities = [...lit.values()].filter((city) => city.id !== selected?.id);
      if (selected) cities.push(selected);
      let positions = points.geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
      let strengths = points.geometry.getAttribute("sparkle") as THREE.BufferAttribute | undefined;
      if (!positions || !strengths || positions.count < cities.length) {
        const capacity = Math.max(128, cities.length * 2);
        points.geometry.dispose();
        points.geometry = new THREE.BufferGeometry();
        positions = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
        strengths = new THREE.BufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
        points.geometry.setAttribute("position", positions);
        points.geometry.setAttribute("sparkle", strengths);
      }
      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        positions.setXYZ(i, city.position.x, city.position.y, city.position.z);
        strengths.setX(i, city === selected ? 2 : 1);
      }
      positions.needsUpdate = strengths.needsUpdate = true;
      points.geometry.setDrawRange(0, cities.length);
    },
    launch(from: THREE.Vector3, to: THREE.Vector3, now: number, onArrival: () => void) {
      const launch = from.clone().normalize();
      const target = to.clone().normalize();
      const angle = launch.angleTo(target);
      const rotation = new THREE.Quaternion().setFromUnitVectors(launch, target);
      const lift = Math.min(0.085, angle * 0.055);
      const steps = Math.max(12, Math.ceil(angle * 100));
      const positions: number[] = [];
      for (let i = 0; i < steps; i++) {
        positions.push(...pointOnPath(launch, rotation, lift, i / steps).toArray(),
          ...pointOnPath(launch, rotation, lift, (i + 1) / steps).toArray());
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geometry.setAttribute("sparkle", new THREE.Float32BufferAttribute([1.6, 1, 0.85, 0.7, 0.55, 0.4, 0.28, 0.18, 0.08], 1));
      const trail = new THREE.Points(geometry, material);
      trail.frustumCulled = false;
      trail.renderOrder = 4;
      scene.add(trail);
      flights.push({ onArrival, start: now, duration: 1250 + Math.min(angle * 850, 1150), positions, trail, launch, rotation, lift });
    },
    update(now: number) {
      let changed = false;
      for (let i = flights.length - 1; i >= 0; i--) {
        const flight = flights[i];
        const t = Math.max(0, (now - flight.start) / flight.duration);
        if (t >= 1) {
          finished.push(...flight.positions);
          flight.trail.removeFromParent();
          flight.trail.geometry.dispose();
          flights.splice(i, 1);
          flight.onArrival();
          changed = true;
          continue;
        }
        const points = flight.trail.geometry.getAttribute("position") as THREE.BufferAttribute;
        const count = Math.min(points.count, 1 + Math.floor(t / 0.017));
        flight.trail.geometry.setDrawRange(0, count);
        for (let j = 0; j < count; j++) {
          const p = pointOnPath(flight.launch, flight.rotation, flight.lift, t - j * 0.017);
          points.setXYZ(j, p.x, p.y, p.z);
        }
        points.needsUpdate = true;
      }
      if (changed) {
        paths.geometry.dispose();
        paths.geometry = new LineSegmentsGeometry().setPositions(finished);
        paths.visible = true;
      }
      return flights.length > 0;
    },
    dispose() {
      for (const flight of flights) flight.trail.geometry.dispose();
      points.geometry.dispose();
      paths.geometry.dispose();
      pathMaterial.dispose();
      material.dispose();
    },
  };
}
