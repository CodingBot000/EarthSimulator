import { assetUrl } from "../assetUrl.js";
import { validateWorldData } from "./validateWorldData.js";

const fetchJson = async (url: string): Promise<unknown> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
};

export const loadWorldData = async (assetBaseUrl: string | URL) => {
  const [world, geometry] = await Promise.all([
    fetchJson(assetUrl(assetBaseUrl, "data/world-data.json")),
    fetchJson(assetUrl(assetBaseUrl, "data/world-geometry-50m.json")),
  ]);
  return validateWorldData(world, geometry);
};
