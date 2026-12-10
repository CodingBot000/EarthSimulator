import * as THREE from "three";
import { CASUAL_DETAIL_ZOOM } from "./settings";

export function createCityDotMaterial(globe: boolean) {
  return new THREE.ShaderMaterial({
    defines: globe ? { GLOBE_DOTS: 1 } : {},
    uniforms: { pointSize: { value: 2 }, opacity: { value: 0.72 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float pointSize;
      void main() {
        #ifdef GLOBE_DOTS
          if (dot(position, cameraPosition) <= 1.02) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          } else {
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        #else
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #endif
        gl_PointSize = pointSize;
      }
    `,
    fragmentShader: `
      uniform float opacity;
      void main() {
        float radius = length(gl_PointCoord - 0.5) * 2.0;
        float alpha = (1.0 - smoothstep(0.42, 1.0, radius)) * opacity;
        gl_FragColor = vec4(0.65, 0.98, 0.83, alpha);
      }
    `,
  });
}

export function styleCityDots(material: THREE.ShaderMaterial, pixelRatio: number, zoom: number) {
  const detailed = zoom >= CASUAL_DETAIL_ZOOM;
  material.uniforms.pointSize.value = pixelRatio * (detailed ? 3.2 : 2);
  material.uniforms.opacity.value = detailed ? 0.88 : 0.72;
}
