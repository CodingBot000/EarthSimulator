import type { SimulatorModule } from "../types";
import { cityDescription, loadCityIndex } from "./cities";
import { loadCityPoints } from "./cityPoints";
import { loadGeography } from "./geography";
import { createGlobe } from "./globe";
import "./styles.css";

export const mount: SimulatorModule["mount"] = (container) => {
  const root = document.createElement("section");
  root.className = "casual";
  root.innerHTML = `
    <div class="casual-stage">
      <div class="casual-status">
        <span class="casual-status-dot" aria-hidden="true"></span>
        <div>
          <strong>도시에 빛을 잇기</strong><p role="status">지구본을 불러오는 중…</p>
          <p class="casual-city-meta" hidden></p>
        </div>
      </div>
      <div class="casual-controls" hidden>
        <div class="casual-zoom" role="group" aria-label="야간 지구본 확대·축소">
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
  let globe: ReturnType<typeof createGlobe> | undefined;
  let mode = "loading";

  function showError(message: string) {
    globe?.dispose();
    globe = undefined;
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
    status.textContent = "지구본을 불러오는 중…";
    try {
      const [data, { cities, points }] = await Promise.all([
        loadGeography(controller.signal),
        loadCityIndex(controller.signal).then(async (cities) => ({
          cities,
          points: await loadCityPoints(cities.points, controller.signal),
        })),
      ]);
      if (controller.signal.aborted) return;
      globe = createGlobe(stage, data, cities, points, (message, completed, city) => {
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
      showError(error instanceof Error ? error.message : "지구본을 열지 못했습니다.");
    }
  }

  controls.querySelector('[aria-label="확대"]')!.addEventListener("click", () => globe?.zoomBy(1.55));
  controls.querySelector('[aria-label="축소"]')!.addEventListener("click", () => globe?.zoomBy(1 / 1.55));
  controls.querySelector("[data-region]")!.addEventListener("click", () => globe?.showRegion());
  controls.querySelector("[data-world]")!.addEventListener("click", () => globe?.showWorld());
  retryDetail.addEventListener("click", () => globe?.retryDetail());
  retry.addEventListener("click", () => void load());
  void load();

  return {
    readState: () => ({ simulator: "Earth3D_Casual", mode, ...globe?.readState() }),
    dispose() {
      request?.abort();
      globe?.dispose();
      root.remove();
    },
  };
};
