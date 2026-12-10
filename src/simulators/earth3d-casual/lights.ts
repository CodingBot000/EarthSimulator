import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

function pointMaterial() {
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

export function createLights(scene: THREE.Scene, cities: THREE.Vector3[]) {
  const material = pointMaterial();
  const cityGeometry = new THREE.BufferGeometry();
  cityGeometry.setAttribute("position", new THREE.Float32BufferAttribute(cities.flatMap((p) => p.toArray()), 3));
  const strength = new THREE.Float32BufferAttribute(new Float32Array(cities.length), 1);
  cityGeometry.setAttribute("sparkle", strength);
  const points = new THREE.Points(cityGeometry, material);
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
  const flights: {
    to: number;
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
    setCityState(index: number, state: number) {
      strength.setX(index, state);
      strength.needsUpdate = true;
    },
    launch(from: number, to: number, now: number) {
      const launch = cities[from].clone().normalize();
      const target = cities[to].clone().normalize();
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
      flights.push({ to, start: now, duration: 1250 + Math.min(angle * 850, 1150), positions, trail, launch, rotation, lift });
    },
    update(now: number, onArrival: (index: number) => void) {
      let changed = false;
      for (let i = flights.length - 1; i >= 0; i--) {
        const flight = flights[i];
        const t = Math.max(0, (now - flight.start) / flight.duration);
        if (t >= 1) {
          finished.push(...flight.positions);
          flight.trail.removeFromParent();
          flight.trail.geometry.dispose();
          flights.splice(i, 1);
          onArrival(flight.to);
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
      cityGeometry.dispose();
      paths.geometry.dispose();
      pathMaterial.dispose();
      material.dispose();
    },
  };
}
