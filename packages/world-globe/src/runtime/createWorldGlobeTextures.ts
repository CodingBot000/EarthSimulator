import * as THREE from "three";
import type { WorldGlobeImageSet } from "../types/worldGlobe.js";

const makeTexture = (image: HTMLImageElement, colorSpace: THREE.ColorSpace) => {
  const texture = new THREE.Texture(image);
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
};

export interface WorldGlobeTextures {
  day: THREE.Texture;
  clouds: THREE.Texture;
  normal: THREE.Texture;
  oceanMask: THREE.Texture;
  stars: THREE.Texture;
}

export const createWorldGlobeTextures = (images: WorldGlobeImageSet): WorldGlobeTextures => ({
  day: makeTexture(images.day, THREE.SRGBColorSpace),
  clouds: makeTexture(images.clouds, THREE.NoColorSpace),
  normal: makeTexture(images.normal, THREE.NoColorSpace),
  oceanMask: makeTexture(images.oceanMask, THREE.NoColorSpace),
  stars: makeTexture(images.stars, THREE.SRGBColorSpace),
});
