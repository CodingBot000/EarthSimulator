import { validateWorldData } from "./validateWorldData";

export async function loadWorldData(assetBaseUrl: URL, signal: AbortSignal) {
  async function fetchJson(file: string): Promise<unknown> {
    const response = await fetch(new URL(`data/${file}`, assetBaseUrl), { signal });
    if (!response.ok) throw new Error(`${file}을 불러오지 못했습니다. (HTTP ${response.status})`);
    return response.json();
  }

  const [world, geometry] = await Promise.all([
    fetchJson("world-data.json"),
    fetchJson("world-geometry-50m.json"),
  ]);
  return validateWorldData(world, geometry);
}
