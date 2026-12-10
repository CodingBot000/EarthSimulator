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
      <div class="globe-message">
        <p role="status"></p>
        <button type="button" hidden>다시 시도</button>
      </div>
    </div>
    <aside class="earth-details" aria-labelledby="selection-title">
      <h2 id="selection-title">선택 정보</h2>
      <div class="selection" role="status" aria-atomic="true">
        <p>지도에서 국가 또는 도시를 선택하세요.</p>
      </div>
      <div class="earth-help">
        <p>드래그로 회전 · 두 손가락으로 확대 및 축소</p>
        <a target="_blank" rel="noopener">데이터 및 텍스처 출처</a>
      </div>
    </aside>
  `;
  container.append(root);

  const viewport = root.querySelector<HTMLElement>(".globe-canvas")!;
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
        },
      });
      mode = "ready";
      message.hidden = true;
      if (retryFocused && document.activeElement === document.body) {
        attribution.focus();
      }
    } catch (error) {
      showError(error);
    }
  }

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
      ...(mode === "error" ? { error: status.textContent } : {}),
    }),
  };
}
