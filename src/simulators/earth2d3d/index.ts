import type { SimulatorSession } from "../types";
import { loadWorldData } from "./data/loadWorldData";
import type { GeographicCoordinate } from "./data/worldData";
import type { MapModule, MapRenderer } from "./mapRenderer";
import { createRoute, type Overlays } from "./overlays";
import "./styles.css";

const mapKinds = ["2d", "3d"] as const;
type MapKind = typeof mapKinds[number];
type Mode = MapKind | "both";
type Tool = "inspect" | "marker" | "route";

const loadMap: Record<MapKind, () => Promise<MapModule>> = {
  "2d": () => import("./map2d"),
  "3d": () => import("./map3d"),
};

const seoul = { latitude: 37.566, longitude: 126.9784 };
const sampleRoute = [seoul, { latitude: 35.6895, longitude: 139.69171 }];

interface Pane {
  close(): void;
  update(): void;
  readState(): object;
}

export function mount(container: HTMLElement): SimulatorSession {
  const root = document.createElement("div");
  root.className = "earth2d3d";
  root.innerHTML = `
    <div class="earth2d3d-modes" role="group" aria-label="지도 보기">
      <button type="button" data-mode="2d" aria-pressed="false">2D만</button>
      <button type="button" data-mode="3d" aria-pressed="false">3D만</button>
      <button type="button" data-mode="both" aria-pressed="false">둘 다</button>
    </div>
    <div data-tools hidden>
      <div class="earth2d3d-tools">
        <div role="group" aria-label="지도 입력">
          <button type="button" data-tool="inspect" aria-pressed="true">지도 탐색</button>
          <button type="button" data-tool="marker" aria-pressed="false">마커 찍기</button>
          <button type="button" data-tool="route" aria-pressed="false">경로 그리기</button>
        </div>
        <div role="group" aria-label="실험 데이터">
          <button type="button" data-action="seoul">서울 마커 추가</button>
          <button type="button" data-action="example">샘플 경로 추가</button>
          <button type="button" data-action="clear">전체 지우기</button>
        </div>
      </div>
      <div class="earth2d3d-feedback">
        <p data-summary role="status"></p>
        <button type="button" data-action="finish" hidden>경로 완료</button>
        <button type="button" data-action="cancel" hidden>경로 취소</button>
      </div>
    </div>
    <div class="earth2d3d-maps" hidden></div>
    <p class="earth2d3d-credits" hidden></p>
  `;
  container.append(root);

  const assetBaseUrl = new URL(`${import.meta.env.BASE_URL}assets/earth2d3d/`, document.baseURI);
  const session = new AbortController();
  const panes = new Map<MapKind, Pane>();
  const maps = root.querySelector<HTMLElement>(".earth2d3d-maps")!;
  const toolbar = root.querySelector<HTMLElement>("[data-tools]")!;
  const credits = root.querySelector<HTMLElement>(".earth2d3d-credits")!;
  const summary = root.querySelector<HTMLElement>("[data-summary]")!;
  const modeButtons = root.querySelectorAll<HTMLButtonElement>("[data-mode]");
  const toolButtons = root.querySelectorAll<HTMLButtonElement>("[data-tool]");
  const action = (name: string) => root.querySelector<HTMLButtonElement>(`[data-action="${name}"]`)!;
  const finish = action("finish");
  const cancel = action("cancel");
  const clear = action("clear");

  let mode: Mode | null = null;
  let tool: Tool = "inspect";
  let nextId = 1;
  let overlays: Overlays = { markers: [], routes: [] };
  let dataRequest: ReturnType<typeof loadWorldData> | undefined;

  function getData() {
    dataRequest ??= loadWorldData(assetBaseUrl, session.signal).catch((error: unknown) => {
      dataRequest = undefined;
      throw error;
    });
    return dataRequest;
  }

  function refresh() {
    const points = overlays.draft?.points.length ?? 0;
    const counts = `마커 ${overlays.markers.length}개 · 경로 ${overlays.routes.length}개`;
    const hint = {
      inspect: "",
      marker: " · 지도에서 마커를 놓을 위치를 선택하세요.",
      route: ` · 지도에서 경유점을 선택하세요. (${points}개)`,
    }[tool];
    summary.textContent = counts + hint;
    finish.hidden = cancel.hidden = tool !== "route";
    finish.disabled = points < 2;
    clear.disabled = !overlays.markers.length && !overlays.routes.length && !points;
    for (const button of toolButtons) button.setAttribute("aria-pressed", String(button.dataset.tool === tool));
    root.classList.toggle("earth2d3d-drawing", tool !== "inspect");
    for (const pane of panes.values()) pane.update();
  }

  function addMarker(coordinate: GeographicCoordinate) {
    overlays = { ...overlays, markers: [...overlays.markers, { id: nextId++, coordinate }] };
    refresh();
  }

  function onPoint(coordinate: GeographicCoordinate) {
    if (tool === "inspect") return;
    if (tool === "marker") {
      addMarker(coordinate);
    } else {
      const points = overlays.draft?.points ?? [];
      const last = points.at(-1);
      if (last?.latitude === coordinate.latitude && last.longitude === coordinate.longitude) return;
      overlays = { ...overlays, draft: createRoute(0, [...points, coordinate]) };
      refresh();
    }
  }

  function openPane(kind: MapKind): Pane {
    const section = document.createElement("section");
    section.dataset.map = kind;
    section.innerHTML = `
      <h2>${kind.toUpperCase()}</h2>
      <div class="earth2d3d-stage" tabindex="-1"></div>
      <div class="earth2d3d-message">
        <p role="status"></p>
        <button type="button" hidden>다시 시도</button>
      </div>
    `;
    if (kind === "2d") maps.prepend(section);
    else maps.append(section);

    const stage = section.querySelector<HTMLElement>(".earth2d3d-stage")!;
    const message = section.querySelector<HTMLElement>(".earth2d3d-message")!;
    const status = message.querySelector<HTMLElement>("p")!;
    const retry = message.querySelector<HTMLButtonElement>("button")!;
    let request: AbortController | undefined;
    let view: MapRenderer | undefined;
    let phase: "loading" | "ready" | "error" = "loading";

    function stop() {
      request?.abort();
      view?.dispose();
      view = undefined;
      stage.replaceChildren();
    }

    async function start() {
      const retryFocused = document.activeElement === retry;
      stop();
      const controller = new AbortController();
      request = controller;
      const { signal } = controller;
      phase = "loading";
      message.hidden = false;
      retry.hidden = true;
      status.setAttribute("role", "status");
      status.textContent = `${kind.toUpperCase()} 지도를 불러오는 중…`;

      function fail(error: unknown) {
        if (signal.aborted) return;
        const focusRetry = section.contains(document.activeElement) || retryFocused;
        stop();
        phase = "error";
        status.setAttribute("role", "alert");
        status.textContent = error instanceof Error ? error.message : String(error);
        retry.hidden = false;
        message.hidden = false;
        if (focusRetry) retry.focus();
      }

      try {
        const [module, data] = await Promise.all([loadMap[kind](), getData()]);
        if (signal.aborted) return;
        const result = await module.mountMap(stage, { data, assetBaseUrl, signal, onPoint, onError: fail });
        if (signal.aborted) {
          result.dispose();
          return;
        }
        view = result;
        view.update(overlays, tool !== "inspect");
        phase = "ready";
        message.hidden = true;
        if (retryFocused && document.activeElement === document.body) stage.focus();
      } catch (error) {
        fail(error);
      }
    }

    retry.addEventListener("click", () => void start());
    void start();
    return {
      close() {
        stop();
        section.remove();
      },
      update: () => view?.update(overlays, tool !== "inspect"),
      readState: () => ({ phase, renderer: view?.readState(), ...(phase === "error" && { error: status.textContent }) }),
    };
  }

  function setMode(next: Mode) {
    mode = next;
    toolbar.hidden = maps.hidden = credits.hidden = false;
    maps.classList.toggle("earth2d3d-side-by-side", mode === "both");
    for (const kind of mapKinds) {
      const pane = panes.get(kind);
      if (mode === "both" || kind === mode) {
        if (!pane) panes.set(kind, openPane(kind));
      } else {
        pane?.close();
        panes.delete(kind);
      }
    }
    for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    credits.replaceChildren();
    if (mode !== "3d") appendCredit("2D 데이터와 이미지 출처", "map2d/DATA_SOURCES.md");
    if (mode !== "2d") appendCredit("3D 데이터와 텍스처 출처", "globe/ATTRIBUTION.md");
  }

  function appendCredit(label: string, path: string) {
    const link = document.createElement("a");
    link.textContent = label;
    link.href = new URL(path, assetBaseUrl).href;
    link.target = "_blank";
    link.rel = "noopener";
    credits.append(link);
  }

  for (const button of modeButtons) button.addEventListener("click", () => setMode(button.dataset.mode as Mode));
  for (const button of toolButtons) {
    button.addEventListener("click", () => {
      tool = button.dataset.tool as Tool;
      refresh();
    });
  }
  action("seoul").addEventListener("click", () => addMarker(seoul));
  action("example").addEventListener("click", () => {
    overlays = { ...overlays, routes: [...overlays.routes, createRoute(nextId++, sampleRoute)] };
    refresh();
  });
  clear.addEventListener("click", () => {
    overlays = { markers: [], routes: [] };
    refresh();
  });
  finish.addEventListener("click", () => {
    const draft = overlays.draft;
    if (!draft || draft.points.length < 2) return;
    overlays = { markers: overlays.markers, routes: [...overlays.routes, { ...draft, id: nextId++ }] };
    tool = "inspect";
    refresh();
    toolButtons[0].focus();
  });
  cancel.addEventListener("click", () => {
    overlays = { ...overlays, draft: undefined };
    tool = "inspect";
    refresh();
    toolButtons[0].focus();
  });
  refresh();

  return {
    dispose() {
      session.abort();
      for (const pane of panes.values()) pane.close();
      panes.clear();
      root.remove();
    },
    readState: () => ({
      simulator: "Earth2D3D", mode, tool,
      markers: overlays.markers,
      routes: overlays.routes.map(({ id, points }) => ({ id, points })),
      draft: overlays.draft?.points ?? [],
      maps: Object.fromEntries([...panes].map(([kind, pane]) => [kind, pane.readState()])),
    }),
  };
}
