import type { WorldGlobeImageSet } from "../types/worldGlobe.js";
import { assetUrl } from "./assetUrl.js";

const loadImage = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.decoding = "async";
  image.crossOrigin = "anonymous";
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`Failed to load globe texture: ${url}`));
  image.src = url;
});

export const loadWorldGlobeImages = async (assetBaseUrl: string | URL): Promise<WorldGlobeImageSet> => {
  const [day, clouds, normal, oceanMask, stars] = await Promise.all([
    loadImage(assetUrl(assetBaseUrl, "textures/earth-day-1k.webp")),
    loadImage(assetUrl(assetBaseUrl, "textures/earth-clouds-1k.webp")),
    loadImage(assetUrl(assetBaseUrl, "textures/earth-normal-1k.webp")),
    loadImage(assetUrl(assetBaseUrl, "textures/earth-ocean-mask-1k.webp")),
    loadImage(assetUrl(assetBaseUrl, "textures/stars-1k.webp")),
  ]);
  return { day, clouds, normal, oceanMask, stars };
};
