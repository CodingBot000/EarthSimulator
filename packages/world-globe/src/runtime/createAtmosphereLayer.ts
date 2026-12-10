import * as THREE from "three";
import { earthAtmosphereFragmentShader, earthAtmosphereVertexShader } from "./shaders/earthAtmosphereShader.js";

export const createAtmosphereLayer = (
  geometry: THREE.BufferGeometry,
  sunDirectionView: THREE.Vector3,
) => {
  const material = new THREE.ShaderMaterial({
    uniforms: { sunDirectionView: { value: sunDirectionView } },
    vertexShader: earthAtmosphereVertexShader,
    fragmentShader: earthAtmosphereFragmentShader,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "atmosphereLayer";
  mesh.scale.setScalar(1.028);
  mesh.renderOrder = 5;
  return mesh;
};
