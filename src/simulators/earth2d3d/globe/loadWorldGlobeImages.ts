import type { WorldGlobeImageSet } from "./worldGlobe.js";

const loadImage = (url: URL, signal: AbortSignal) => new Promise<HTMLImageElement>((resolve, reject) => {
  signal.throwIfAborted();
  const image = new Image();
  image.decoding = "async";
  image.crossOrigin = "anonymous";
  const cleanUp = () => {
    signal.removeEventListener("abort", abort);
    image.onload = image.onerror = null;
  };
  const abort = () => {
    cleanUp();
    image.removeAttribute("src");
    reject(signal.reason);
  };
  signal.addEventListener("abort", abort, { once: true });
  image.onload = () => {
    cleanUp();
    resolve(image);
  };
  image.onerror = () => {
    cleanUp();
    reject(new Error(`${url.pathname.split("/").at(-1)} 텍스처를 불러오지 못했습니다.`));
  };
  image.src = url.href;
});

export const loadWorldGlobeImages = async (assetBaseUrl: URL, signal: AbortSignal): Promise<WorldGlobeImageSet> => {
  const load = (file: string) => loadImage(new URL(`globe/textures/${file}`, assetBaseUrl), signal);
  const [day, clouds, normal, oceanMask, stars] = await Promise.all([
    load("earth-day-1k.webp"),
    load("earth-clouds-1k.webp"),
    load("earth-normal-1k.webp"),
    load("earth-ocean-mask-1k.webp"),
    load("stars-1k.webp"),
  ]);
  return { day, clouds, normal, oceanMask, stars };
};
