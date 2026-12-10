import "./styles.css";
import type { SimulatorModule, SimulatorSession } from "./simulators/types";

interface Simulator {
  name: string;
  load(): Promise<SimulatorModule>;
}

const simulators: (Simulator | { name: string })[] = [
  { name: "Earth3D", load: () => import("./simulators/earth3d") },
  { name: "Earth2D", load: () => import("./simulators/earth2d") },
  { name: "Earth2D3D", load: () => import("./simulators/earth2d3d") },
  { name: "Earth3D_Casual", load: () => import("./simulators/earth3d-casual") },
  { name: "Earth_Casual_2D", load: () => import("./simulators/earth-casual-2d") },
];

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("앱 컨테이너가 없습니다.");

const launcher = document.createElement("div");
launcher.className = "launcher";
launcher.setAttribute("aria-label", "시뮬레이터 선택");

const screen = document.createElement("section");
screen.className = "simulator";
screen.hidden = true;
screen.setAttribute("aria-labelledby", "simulator-title");
screen.innerHTML = `
  <header class="simulator-header">
    <button type="button" class="back-button">‹ 메인 화면</button>
    <h1 id="simulator-title" tabindex="-1"></h1>
  </header>
  <div class="simulator-content"></div>
`;
app.append(launcher, screen);

const back = screen.querySelector<HTMLButtonElement>(".back-button")!;
const title = screen.querySelector<HTMLElement>("#simulator-title")!;
const content = screen.querySelector<HTMLElement>(".simulator-content")!;
let active: { simulator: Simulator; trigger: HTMLButtonElement } | undefined;
let session: SimulatorSession | undefined;
let screenState = "launcher";

const showLauncher = () => {
  const trigger = active?.trigger;
  active = undefined;
  session?.dispose();
  session = undefined;
  screenState = "launcher";
  content.replaceChildren();
  screen.hidden = true;
  launcher.hidden = false;
  trigger?.focus();
};

async function loadSimulator(view: NonNullable<typeof active>) {
  screenState = "loading";
  const status = document.createElement("p");
  status.className = "screen-status";
  status.setAttribute("role", "status");
  status.textContent = `${view.simulator.name} 불러오는 중…`;
  content.replaceChildren(status);

  try {
    const module = await view.simulator.load();
    if (active !== view) return;
    content.replaceChildren();
    session = module.mount(content);
  } catch (error) {
    if (active !== view) return;
    screenState = "error";
    status.setAttribute("role", "alert");
    status.textContent = error instanceof Error ? error.message : "시뮬레이터를 열지 못했습니다.";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "다시 시도";
    retry.addEventListener("click", () => void loadSimulator(view));
    content.replaceChildren(status, retry);
    retry.focus();
  }
}

for (const simulator of simulators) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "launcher-button";
  trigger.textContent = simulator.name;
  launcher.append(trigger);

  if (!("load" in simulator)) {
    trigger.disabled = true;
    trigger.title = "준비 중";
    continue;
  }

  trigger.addEventListener("click", () => {
    const view = { simulator, trigger };
    active = view;
    title.textContent = simulator.name;
    launcher.hidden = true;
    screen.hidden = false;
    title.focus();
    void loadSimulator(view);
  });
}

back.addEventListener("click", showLauncher);

if (import.meta.env.DEV || import.meta.env.MODE === "verification") {
  Object.assign(window, {
    render_game_to_text: () => JSON.stringify(
      session?.readState() ?? { mode: screenState, simulator: active?.simulator.name ?? null },
    ),
  });
}
