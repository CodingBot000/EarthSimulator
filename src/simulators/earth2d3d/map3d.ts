import { createWorldGlobe } from "./globe/createWorldGlobe";
import { loadWorldGlobeImages } from "./globe/loadWorldGlobeImages";
import type { MapOptions, MapRenderer } from "./mapRenderer";

export async function mountMap(container: HTMLElement, options: MapOptions): Promise<MapRenderer> {
  const images = await loadWorldGlobeImages(options.assetBaseUrl, options.signal);
  options.signal.throwIfAborted();

  const globe = createWorldGlobe({
    container,
    data: options.data,
    images,
    ariaLabel: "연동용 3D 지구본",
    callbacks: {
      onCountrySelected(country, coordinate) {
        globe.updateSelection({
          selectedCountryId: country?.id ?? null,
          selectedCityId: null,
          focusedCoordinate: coordinate,
        });
      },
      onCitySelected(city) {
        globe.updateSelection({ selectedCountryId: city.countryId, selectedCityId: city.id, focusedCoordinate: city });
      },
      onSurfacePoint: options.onPoint,
      onError: options.onError,
    },
  });

  return { update: globe.updateOverlays, dispose: globe.dispose, readState: globe.readState };
}
