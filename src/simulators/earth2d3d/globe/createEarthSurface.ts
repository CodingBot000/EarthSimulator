import * as THREE from "three";
import type { WorldGlobeTextures } from "./createWorldGlobeTextures.js";
import { earthSurfaceFragmentShader, earthSurfaceVertexShader } from "./shaders/earthSurfaceShader.js";

export interface EarthSurfaceLayer {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  material: THREE.ShaderMaterial;
}

export const createEarthSurface = (
  geometry: THREE.BufferGeometry,
  textures: WorldGlobeTextures,
  sunDirectionView: THREE.Vector3,
): EarthSurfaceLayer => {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      dayMap: { value: textures.day },
      normalMap: { value: textures.normal },
      oceanMask: { value: textures.oceanMask },
      cloudMap: { value: textures.clouds },
      normalStrength: { value: 0.32 },
      exposure: { value: 1.04 },
      cloudShadowStrength: { value: 0.28 },
      cloudOffset: { value: 0 },
      sunDirectionView: { value: sunDirectionView },
    },
    vertexShader: earthSurfaceVertexShader,
    fragmentShader: earthSurfaceFragmentShader,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "earthSurface";
  return { mesh, material };
};
