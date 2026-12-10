import type { CityData, CountryData, GeographicCoordinate, WorldDataBundle } from "../data/worldData.js";
import type { Overlays } from "../overlays.js";

export interface WorldGlobeSelection {
  selectedCountryId: string | null;
  selectedCityId: string | null;
  focusedCoordinate?: GeographicCoordinate | null;
}

export interface WorldGlobeCallbacks {
  onCountrySelected(country: CountryData | null, coordinate: GeographicCoordinate): void;
  onCitySelected(city: CityData): void;
  onSurfacePoint(coordinate: GeographicCoordinate): void;
  onError(error: Error): void;
}

export interface WorldGlobeRuntime {
  updateSelection(selection: WorldGlobeSelection): void;
  updateOverlays(overlays: Overlays, drawing: boolean): void;
  readState(): object;
  dispose(): void;
}

export interface WorldGlobeCreateOptions {
  container: HTMLElement;
  data: WorldDataBundle;
  images: WorldGlobeImageSet;
  callbacks: WorldGlobeCallbacks;
  initialFocus?: GeographicCoordinate;
  ariaLabel?: string;
}

export interface WorldGlobeImageSet {
  day: HTMLImageElement;
  clouds: HTMLImageElement;
  normal: HTMLImageElement;
  oceanMask: HTMLImageElement;
  stars: HTMLImageElement;
}
