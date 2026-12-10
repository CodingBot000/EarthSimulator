import type { CityData, CountryData, GeographicCoordinate, WorldDataBundle } from "./worldData.js";

export interface WorldGlobeSelection {
  selectedCountryId: string | null;
  selectedCityId: string | null;
  focusedCoordinate?: GeographicCoordinate | null;
}

export interface WorldGlobeCallbacks {
  onCountrySelected(country: CountryData | null, coordinate: GeographicCoordinate): void;
  onCitySelected(city: CityData): void;
  onError(error: Error): void;
  onZoomChanged?(zoom: number): void;
}

export interface WorldGlobeRuntime {
  updateSelection(selection: WorldGlobeSelection): void;
  setZoom(zoom: number): void;
  dispose(): void;
}

export interface WorldGlobeZoomLimits {
  min: number;
  max: number;
}

export interface WorldGlobeCreateOptions {
  container: HTMLElement;
  data: WorldDataBundle;
  images: WorldGlobeImageSet;
  callbacks: WorldGlobeCallbacks;
  initialFocus?: GeographicCoordinate;
  ariaLabel?: string;
  zoomLimits?: WorldGlobeZoomLimits;
}

export interface WorldGlobeImageSet {
  day: HTMLImageElement;
  clouds: HTMLImageElement;
  normal: HTMLImageElement;
  oceanMask: HTMLImageElement;
  stars: HTMLImageElement;
}
