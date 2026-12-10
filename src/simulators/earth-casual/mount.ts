import { cityDescription, loadCityIndex } from "../earth3d-casual/cities";
import { loadCityPoints } from "../earth3d-casual/cityPoints";
import { loadGeography } from "../earth3d-casual/geography";
import "../earth3d-casual/styles.css";
import { CASUAL_ZOOM_STEP } from "./settings";
import type { SimulatorSession } from "../types";
import type { City } from "../earth3d-casual/cities";

export interface CasualView extends SimulatorSession {
  zoomBy(multiplier: number): void;
  showRegion(): void;
  showWorld(): void;
  retryDetail(): void;
}

interface Options {
  name: string;
  mapName: string;
  flat?: boolean;
  createView: (
    stage: HTMLElement,
    data: Awaited<ReturnType<typeof loadGeography>>,
    cityIndex: Awaited<ReturnType<typeof loadCityIndex>>,
    points: Awaited<ReturnType<typeof loadCityPoints>>,
    onStatus: (message: string, completed: number, city?: City) => void,
    onLost: () => void,
    onDetailError: (failed: boolean) => void,
  ) => CasualView;
}

export function mountCasual(container: HTMLElement, options: Options): SimulatorSession {
  const root = document.createElement("section");
  root.className = options.flat ? "casual casual-flat" : "casual";
  root.innerHTML = `
    <div class="casual-stage">
      <div class="casual-status">
        <span class="casual-status-dot" aria-hidden="true"></span>
        <div>
          <strong>도시에 빛을 잇기</strong><p role="status">${options.mapName} 불러오는 중…</p>
          <p class="casual-city-meta" hidden></p>
        </div>
      </div>
      <div class="casual-controls" hidden>
        <div class="casual-zoom" role="group" aria-label="${options.mapName} 확대·축소">
          <button type="button" aria-label="확대">+</button>
          <button type="button" aria-label="축소">−</button>
        </div>
        <button type="button" data-region>한반도</button>
        <button type="button" data-world>지구 전체</button>
        <button type="button" data-detail-retry hidden>상세 지도 다시 시도</button>
      </div>
      <div class="casual-count" hidden>이어진 도시 경로 <output>0</output></div>
      <button type="button" class="casual-retry" hidden>다시 시도</button>
    </div>
    <a class="casual-credit" target="_blank" rel="noopener">지도 데이터 출처</a>`;
  container.append(root);
  const stage = root.querySelector<HTMLElement>(".casual-stage")!;
  const controls = stage.querySelector<HTMLElement>(".casual-controls")!;
  const count = stage.querySelector<HTMLElement>(".casual-count")!;
  const output = count.querySelector("output")!;
  const status = stage.querySelector<HTMLElement>("[role=status]")!;
  const cityMeta = stage.querySelector<HTMLElement>(".casual-city-meta")!;
  const retry = stage.querySelector<HTMLButtonElement>(".casual-retry")!;
  const retryDetail = controls.querySelector<HTMLButtonElement>("[data-detail-retry]")!;
  root.querySelector("a")!.href = `${import.meta.env.BASE_URL}assets/earth3d-casual/ATTRIBUTION.md`;

  let request: AbortController | undefined;
  let view: CasualView | undefined;
  let mode = "loading";

  function showError(message: string) {
    view?.dispose();
    view = undefined;
    mode = "error";
    status.textContent = message;
    cityMeta.hidden = true;
    controls.hidden = count.hidden = true;
    retry.hidden = false;
  }

  async function load() {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    mode = "loading";
    retry.hidden = true;
    status.textContent = `${options.mapName} 불러오는 중…`;
    try {
      const [data, { cities, points }] = await Promise.all([
        loadGeography(controller.signal),
        loadCityIndex(controller.signal).then(async (cities) => ({
          cities,
          points: await loadCityPoints(cities.points, controller.signal),
        })),
      ]);
      if (controller.signal.aborted) return;
      view = options.createView(stage, data, cities, points, (message, completed, city) => {
        status.textContent = message;
        output.value = String(completed);
        cityMeta.textContent = city ? cityDescription(city, cities) : "";
        cityMeta.hidden = !cityMeta.textContent;
      }, () => showError("그래픽 연결이 끊겼습니다. 다시 시도해 주세요."), (failed) => {
        retryDetail.hidden = !failed;
      });
      mode = "ready";
      status.textContent = "출발 도시를 선택하세요.";
      output.value = "0";
      controls.hidden = count.hidden = false;
    } catch (error) {
      if (controller.signal.aborted) return;
      controller.abort();
      showError(error instanceof Error ? error.message : `${options.mapName} 열기에 실패했습니다.`);
    }
  }

  controls.querySelector('[aria-label="확대"]')!.addEventListener("click", () => view?.zoomBy(CASUAL_ZOOM_STEP));
  controls.querySelector('[aria-label="축소"]')!.addEventListener("click", () => view?.zoomBy(1 / CASUAL_ZOOM_STEP));
  controls.querySelector("[data-region]")!.addEventListener("click", () => view?.showRegion());
  controls.querySelector("[data-world]")!.addEventListener("click", () => view?.showWorld());
  retryDetail.addEventListener("click", () => view?.retryDetail());
  retry.addEventListener("click", () => void load());
  void load();

  return {
    readState: () => ({ simulator: options.name, mode, ...view?.readState() }),
    dispose() {
      request?.abort();
      view?.dispose();
      root.remove();
    },
  };
}
