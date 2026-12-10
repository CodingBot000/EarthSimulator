import {
  createWorldGlobe,
  loadWorldGlobeImages,
  type WorldGlobeRuntime,
} from "@speakworld/world-globe";
import {
  buildWorldDataIndex,
  loadWorldData,
  type GeographicCoordinate,
} from "@speakworld/world-globe/data";
import "@speakworld/world-globe/styles.css";
import type { SimulatorSession } from "./types";

const assetBaseUrl = `${import.meta.env.BASE_URL}assets/world-globe/`;
const zoomLimits = { min: 1, max: 16 };
const zoomStep = 1.25;

interface Selection {
  kind: "country" | "city" | "unregistered";
  name: string;
  countryId: string | null;
  cityId: string | null;
  geonameId?: number;
  coordinate: GeographicCoordinate;
}

export function mount(container: HTMLElement): SimulatorSession {
  const root = document.createElement("div");
  root.className = "earth-layout";
  root.innerHTML = `
    <div class="globe-stage">
      <div class="globe-canvas"></div>
      <div class="globe-zoom-controls" role="group" aria-label="지구본 확대·축소" hidden>
        <button type="button" class="zoom-in" aria-label="지구본 확대">+</button>
        <button type="button" class="zoom-out" aria-label="지구본 축소">−</button>
      </div>
      <div class="globe-message">
        <p role="status"></p>
        <button type="button" hidden>다시 시도</button>
      </div>
    </div>
    <aside class="earth-details" aria-labelledby="selection-title">
      <div class="earth-zoom-readout" hidden>
        <label for="earth3d-zoom">현재 배율</label>
        <output id="earth3d-zoom"></output>
      </div>
      <h2 id="selection-title">선택 정보</h2>
      <div class="selection" role="status" aria-atomic="true">
        <p>지도에서 국가 또는 도시를 선택하세요.</p>
      </div>
      <div class="earth-help">
        <p>드래그로 회전 · 휠 또는 두 손가락으로 확대·축소</p>
        <a target="_blank" rel="noopener">데이터 및 텍스처 출처</a>
      </div>
    </aside>
  `;
  container.append(root);

  const viewport = root.querySelector<HTMLElement>(".globe-canvas")!;
  const zoomControls = root.querySelector<HTMLElement>(".globe-zoom-controls")!;
  const zoomIn = zoomControls.querySelector<HTMLButtonElement>(".zoom-in")!;
  const zoomOut = zoomControls.querySelector<HTMLButtonElement>(".zoom-out")!;
  const zoomReadout = root.querySelector<HTMLElement>(".earth-zoom-readout")!;
  const zoomOutput = zoomReadout.querySelector<HTMLOutputElement>("output")!;
  const message = root.querySelector<HTMLElement>(".globe-message")!;
  const status = message.querySelector<HTMLElement>("p")!;
  const retry = message.querySelector<HTMLButtonElement>("button")!;
  const panel = root.querySelector<HTMLElement>(".selection")!;
  const attribution = root.querySelector<HTMLAnchorElement>(".earth-help a")!;
  attribution.href = `${assetBaseUrl}ATTRIBUTION.md`;

  let disposed = false;
  let globe: WorldGlobeRuntime | undefined;
  let mode: "loading" | "ready" | "error" = "loading";
  let selection: Selection | null = null;
  let zoom = zoomLimits.min;

  function showZoom(value: number) {
    zoom = value;
    zoomOutput.value = `${value.toFixed(2)}×`;
    zoomIn.disabled = value >= zoomLimits.max;
    zoomOut.disabled = value <= zoomLimits.min;
  }

  function showSelection(next: Selection, countryName?: string) {
    selection = next;
    globe?.updateSelection({
      selectedCountryId: next.countryId,
      selectedCityId: next.cityId,
      focusedCoordinate: next.coordinate,
    });

    const name = document.createElement("strong");
    name.textContent = next.name;
    const details = document.createElement("dl");
    const rows = {
      국가: countryName,
      "국가 ID": next.countryId,
      "도시 ID": next.cityId,
      "GeoNames ID": next.geonameId,
      위도: next.coordinate.latitude.toFixed(4) + "°",
      경도: next.coordinate.longitude.toFixed(4) + "°",
    };
    for (const [label, value] of Object.entries(rows)) {
      if (value == null) continue;
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = String(value);
      details.append(term, description);
    }
    panel.replaceChildren(name, details);
  }

  function clearGlobe() {
    globe?.dispose();
    globe = undefined;
    viewport.replaceChildren();
    zoomControls.hidden = true;
    zoomReadout.hidden = true;
  }

  function showError(error: unknown) {
    if (disposed) return;
    clearGlobe();
    mode = "error";
    status.textContent = error instanceof Error ? error.message : String(error);
    status.setAttribute("role", "alert");
    message.hidden = false;
    retry.hidden = false;
    if (root.contains(document.activeElement)) retry.focus();
  }

  async function start() {
    const retryFocused = document.activeElement === retry;
    clearGlobe();
    selection = null;
    showZoom(zoomLimits.min);
    const instruction = document.createElement("p");
    instruction.textContent = "지도에서 국가 또는 도시를 선택하세요.";
    panel.replaceChildren(instruction);
    mode = "loading";
    status.setAttribute("role", "status");
    status.textContent = "지구본 데이터와 텍스처 불러오는 중…";
    message.hidden = false;
    retry.hidden = true;

    try {
      const [data, images] = await Promise.all([
        loadWorldData(assetBaseUrl),
        loadWorldGlobeImages(assetBaseUrl),
      ]);
      if (disposed) return;
      const { countriesById } = buildWorldDataIndex(data);
      globe = createWorldGlobe({
        container: viewport,
        data,
        images,
        ariaLabel: "국가와 도시를 선택할 수 있는 3D 지구본",
        zoomLimits,
        callbacks: {
          onCountrySelected(country, coordinate) {
            showSelection({
              kind: country ? "country" : "unregistered",
              name: country?.name.ko ?? "등록된 지리 정보 없음",
              countryId: country?.id ?? null,
              cityId: null,
              coordinate,
            });
          },
          onCitySelected(city) {
            showSelection({
              kind: "city",
              name: city.name.local,
              countryId: city.countryId,
              cityId: city.id,
              geonameId: city.geonameId,
              coordinate: { latitude: city.latitude, longitude: city.longitude },
            }, countriesById.get(city.countryId)?.name.ko);
          },
          onError: showError,
          onZoomChanged: showZoom,
        },
      });
      mode = "ready";
      message.hidden = true;
      zoomControls.hidden = false;
      zoomReadout.hidden = false;
      if (retryFocused && document.activeElement === document.body) {
        attribution.focus();
      }
    } catch (error) {
      showError(error);
    }
  }

  zoomIn.addEventListener("click", () => globe?.setZoom(zoom * zoomStep));
  zoomOut.addEventListener("click", () => globe?.setZoom(zoom / zoomStep));
  retry.addEventListener("click", () => void start());
  void start();

  return {
    dispose() {
      disposed = true;
      clearGlobe();
      root.remove();
    },
    readState: () => ({
      simulator: "Earth3D",
      mode,
      selection,
      ...(mode === "ready" ? { zoom: { value: zoom, ...zoomLimits } } : {}),
      ...(mode === "error" ? { error: status.textContent } : {}),
    }),
  };
}
