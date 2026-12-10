import { useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  WorldMap,
  type WorldMapHandle,
  type WorldMapSelection,
  type WorldMapViewState,
} from "@they-call-it-earth/world-map-2d";
import { WORLD_MAP_DATA } from "@they-call-it-earth/world-map-2d/data";
import "@they-call-it-earth/world-map-2d/styles.css";
import backgroundUrl from "@they-call-it-earth/world-map-2d/assets/world-map.webp?url";
import cityAtlasUrl from "@they-call-it-earth/world-map-2d/assets/world-map-cities-5x2.webp?url";
import "./earth2d.css";
import type { SimulatorSession } from "./types";

const assets = { backgroundUrl, cityAtlasUrl };
const labels = {
  map: "국가와 도시를 선택할 수 있는 2D 세계지도",
  zoomIn: "지도 확대",
  zoomOut: "지도 축소",
};
const seoul = WORLD_MAP_DATA.cities.find((city) => city.id === "seoul");

interface Earth2DProps {
  onSelect(selection: WorldMapSelection): void;
  onViewChange(view: WorldMapViewState): void;
}

function Earth2D({ onSelect, onViewChange }: Earth2DProps) {
  const map = useRef<WorldMapHandle>(null);
  const selectionTitleId = useId();
  const [selection, setSelection] = useState<WorldMapSelection | null>(null);
  const selectedCountryId = selection?.kind === "city" ? selection.countryId : selection?.id;
  const selectedCityId = selection?.kind === "city" ? selection.id : null;

  function select(next: WorldMapSelection) {
    setSelection(next);
    onSelect(next);
  }

  function findSeoul() {
    if (!seoul) return;
    select({
      kind: "city",
      id: seoul.id,
      countryId: seoul.countryId,
      latitude: seoul.latitude,
      longitude: seoul.longitude,
      metadata: seoul,
    });
    map.current?.focusCoordinates(seoul, 3);
  }

  return (
    <div className="earth-layout">
      <WorldMap
        ref={map}
        className="earth2d-map"
        data={WORLD_MAP_DATA}
        assets={assets}
        labels={labels}
        countryLabel={(country) => country.name.ko}
        selectedCountryId={selectedCountryId}
        selectedCityId={selectedCityId}
        onSelect={select}
        onViewChange={onViewChange}
      />
      <aside className="earth-details" aria-labelledby={selectionTitleId}>
        <h2 id={selectionTitleId}>선택 정보</h2>
        <div className="selection" role="status" aria-atomic="true">
          <SelectionDetails selection={selection} />
        </div>
        <div className="earth-help">
          {seoul && <button type="button" onClick={findSeoul}>서울 찾기</button>}
          <p>드래그로 이동 · 휠이나 두 손가락으로 확대 및 축소</p>
          <p>
            도시 데이터는 TheyCallItEarth가 <a href="https://www.geonames.org/">GeoNames</a>
            {" ("}<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
            {")에서 선별했습니다. 국가 경계는 "}
            <a href="https://www.naturalearthdata.com/">Natural Earth</a>에서 제공했습니다.
          </p>
        </div>
      </aside>
    </div>
  );
}

function SelectionDetails({ selection }: { selection: WorldMapSelection | null }) {
  if (!selection) {
    return <p>지도에서 국가 또는 도시를 선택하세요.</p>;
  }

  if (selection.kind === "country") {
    return (
      <>
        <strong>{selection.metadata.name.ko}</strong>
        <dl>
          <dt>국가 ID</dt><dd>{selection.id}</dd>
          <dt>등록 도시</dt><dd>{selection.metadata.cityIds.length}개</dd>
        </dl>
      </>
    );
  }

  const country = WORLD_MAP_DATA.countries.find(({ id }) => id === selection.countryId);
  return (
    <>
      <strong>{selection.metadata.localName}</strong>
      <dl>
        <dt>국가</dt><dd>{country?.name.ko ?? selection.metadata.country}</dd>
        <dt>국가 ID</dt><dd>{selection.countryId}</dd>
        <dt>도시 ID</dt><dd>{selection.id}</dd>
        <dt>GeoNames ID</dt><dd>{selection.metadata.geonameId}</dd>
        <dt>위도</dt><dd>{selection.latitude.toFixed(4)}°</dd>
        <dt>경도</dt><dd>{selection.longitude.toFixed(4)}°</dd>
      </dl>
    </>
  );
}

export function mount(container: HTMLElement): SimulatorSession {
  const root = createRoot(container);
  let view: WorldMapViewState | undefined;
  let selection: WorldMapSelection | null = null;

  root.render(
    <Earth2D
      onSelect={(next) => { selection = next; }}
      onViewChange={(next) => { view = next; }}
    />,
  );

  return {
    dispose: () => root.unmount(),
    readState: () => ({ simulator: "Earth2D", mode: view ? "ready" : "loading", view, selection }),
  };
}
