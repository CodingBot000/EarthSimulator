import * as THREE from "three";
import type { WorldGlobeTextures } from "./createWorldGlobeTextures.js";
import { earthCloudFragmentShader, earthCloudVertexShader } from "./shaders/earthCloudShader.js";

export interface CloudLayer {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  material: THREE.ShaderMaterial;
}

export const createCloudLayer = (
  geometry: THREE.BufferGeometry,
  textures: WorldGlobeTextures,
  sunDirectionView: THREE.Vector3,
): CloudLayer => {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      cloudMap: { value: textures.clouds },
      cloudOffset: { value: 0 },
      sunDirectionView: { value: sunDirectionView },
    },
    vertexShader: earthCloudVertexShader,
    fragmentShader: earthCloudFragmentShader,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "cloudLayer";
  mesh.scale.setScalar(1.01);
  mesh.renderOrder = 4;
  return { mesh, material };
};
