import * as THREE from "three";

export const createStarfield = (texture: THREE.Texture) => {
  const geometry = new THREE.SphereGeometry(9, 48, 24);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.BackSide,
    color: 0x9eb6ca,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "starfield";
  mesh.renderOrder = -1;
  return mesh;
};
