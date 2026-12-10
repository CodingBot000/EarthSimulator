import { useMemo, useState, type MouseEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  WorldMap, projectCoordinates, type WorldMapData, type WorldMapSelection, type WorldMapViewState,
} from "@they-call-it-earth/world-map-2d";
import "@they-call-it-earth/world-map-2d/styles.css";
import type { GeographicCoordinate, WorldDataBundle } from "./data/worldData";
import type { MapOptions, MapRenderer } from "./mapRenderer";
import { markerColor, routeColor, type Overlays } from "./overlays";

export function toWorldMapData({ world, geometry }: WorldDataBundle): WorldMapData {
  const countries = world.regions.flatMap((region) => region.countries);
  return {
    dataVersion: world.dataVersion,
    projection: world.projection,
    contentBounds: geometry.contentBounds,
    countries: countries.map(({ id, isoAlpha3, m49Code, regionId, name, colorAccent, labelCoordinate, geometryId, cities }) => ({
      id, isoAlpha3, m49Code, regionId, name, colorAccent, labelCoordinate, geometryId,
      cityIds: cities.map((city) => city.id),
    })),
    cities: countries.flatMap((country) => country.cities.map((city) => {
      const { id, name, countryId, admin1Code, admin1Name, latitude, longitude, geonameId, population, colorAccent, role, mapTier, source } = city;
      return { id, name: name.en, localName: name.local, countryId, country: country.name.en,
        admin1Code, admin1Name, latitude, longitude, geonameId, population, colorAccent, role, mapTier, source };
    })),
    geometryById: Object.fromEntries(geometry.countries.map((country) => [country.id, country])),
  };
}

interface MapProps {
  data: WorldMapData;
  viewBox: WorldDataBundle["geometry"]["viewBox"];
  assets: { backgroundUrl: string; cityAtlasUrl: string };
  overlays: Overlays;
  drawing: boolean;
  onPoint: MapOptions["onPoint"];
  onViewChange(view: WorldMapViewState): void;
}

const labels = { map: "연동용 2D 세계지도", zoomIn: "2D 지도 확대", zoomOut: "2D 지도 축소" };
const countryLabel = (country: WorldMapData["countries"][number]) => country.name.ko;

function Map2D({ data, viewBox, assets, overlays, drawing, onPoint, onViewChange }: MapProps) {
  const [selection, select] = useState<WorldMapSelection | null>(null);
  const bounds = data.contentBounds;
  const [x, y, width, height] = viewBox;
  const projected = useMemo(() => {
    const project = (coordinate: GeographicCoordinate) => projectCoordinates(coordinate, bounds);
    const linePoints = (coordinates: readonly GeographicCoordinate[]) => coordinates.map((coordinate) => {
      const point = project(coordinate);
      return `${point.x.toFixed(3)},${point.y.toFixed(3)}`;
    }).join(" ");
    return {
      markers: overlays.markers.map(({ id, coordinate }) => ({ id, ...project(coordinate) })),
      routes: overlays.routes.map(({ id, segments }) => ({ id, lines: segments.map(linePoints) })),
      draft: overlays.draft?.segments.map(linePoints) ?? [],
      waypoints: overlays.draft?.points.map(project) ?? [],
    };
  }, [overlays, bounds]);

  function onClick(event: MouseEvent<SVGRectElement>) {
    const transform = event.currentTarget.getScreenCTM();
    if (!transform) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
    const longitude = ((point.x - bounds.x) / bounds.width) * 360 - 180;
    const latitude = 90 - ((point.y - bounds.y) / bounds.height) * 180;
    if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) onPoint({ latitude, longitude });
  }

  return (
    <WorldMap
      data={data}
      assets={assets}
      labels={labels}
      countryLabel={countryLabel}
      selectedCountryId={selection?.kind === "city" ? selection.countryId : selection?.id}
      selectedCityId={selection?.kind === "city" ? selection.id : null}
      onSelect={(next) => { if (!drawing) select(next); }}
      onViewChange={onViewChange}
      overlays={{ afterCities: ({ zoom }) => (
        <>
          <g aria-hidden="true" pointerEvents="none" stroke={routeColor}>
            {projected.routes.map(({ id, lines }) => (
              <g key={id} data-overlay-route={id}>
                {lines.map((line, index) => <polyline key={index} points={line} />)}
              </g>
            ))}
            <g data-overlay-draft>
              {projected.draft.map((line, index) => <polyline key={index} points={line} />)}
              {projected.waypoints.map((point, index) => (
                <circle key={index} cx={point.x} cy={point.y} r={4.5 / zoom} fill={routeColor} />
              ))}
            </g>
            {projected.markers.map((marker) => (
              <circle key={marker.id} data-overlay-marker={marker.id} cx={marker.x} cy={marker.y}
                r={7 / zoom} fill={markerColor} stroke="#281322" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
          {drawing && <rect data-overlay-input aria-hidden="true" {...{ x, y, width, height }}
            fill="transparent" pointerEvents="all" onClick={onClick} />}
        </>
      ) }}
    />
  );
}

export function mountMap(container: HTMLElement, options: MapOptions): MapRenderer {
  options.signal.throwIfAborted();
  const root = createRoot(container, {
    onUncaughtError(error) {
      queueMicrotask(() => options.onError(error instanceof Error ? error : new Error(String(error))));
    },
  });
  const data = toWorldMapData(options.data);
  const assets = {
    backgroundUrl: new URL("map2d/world-map.webp", options.assetBaseUrl).href,
    cityAtlasUrl: new URL("map2d/world-map-cities-5x2.webp", options.assetBaseUrl).href,
  };
  let view: Pick<WorldMapViewState, "zoom" | "offset"> | undefined;
  const onViewChange = ({ zoom, offset }: WorldMapViewState) => { view = { zoom, offset }; };

  function update(overlays: Overlays, drawing: boolean) {
    root.render(<Map2D {...{ data, assets, overlays, drawing, onViewChange }}
      viewBox={options.data.geometry.viewBox} onPoint={options.onPoint} />);
  }
  update({ markers: [], routes: [] }, false);
  return { update, dispose: () => root.unmount(), readState: () => ({ view }) };
}
