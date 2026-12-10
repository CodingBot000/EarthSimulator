import type { GeographicCoordinate, WorldDataBundle } from "./data/worldData";
import type { Overlays } from "./overlays";

export interface MapOptions {
  data: WorldDataBundle;
  assetBaseUrl: URL;
  signal: AbortSignal;
  onPoint(coordinate: GeographicCoordinate): void;
  onError(error: Error): void;
}

export interface MapRenderer {
  update(overlays: Overlays, drawing: boolean): void;
  dispose(): void;
  readState(): object;
}

export interface MapModule {
  mountMap(container: HTMLElement, options: MapOptions): MapRenderer | Promise<MapRenderer>;
}
