import type { City, CityPointHit, CityPointTarget } from "../earth3d-casual/cities";

const citiesPerPage = 12;

export function createCityPicker(
  stage: HTMLElement,
  resolve: (target: CityPointTarget) => Promise<City | undefined>,
  select: (city: Promise<City | undefined>) => void,
  describe: (city: City) => string,
) {
  const dialog = document.createElement("dialog");
  dialog.className = "casual-city-picker";
  dialog.setAttribute("aria-label", "도시 선택");
  dialog.innerHTML = `
    <header><h2>도시 선택</h2><button type="button" data-close autofocus>닫기</button></header>
    <p role="status"></p>
    <ul aria-label="가까운 도시"></ul>
    <div class="casual-picker-actions">
      <button type="button" data-retry hidden>다시 불러오기</button>
      <button type="button" data-previous hidden>이전</button>
      <button type="button" data-next hidden>다음</button>
    </div>`;
  stage.after(dialog);
  const summary = dialog.querySelector<HTMLElement>("[role=status]")!;
  const list = dialog.querySelector("ul")!;
  const retry = dialog.querySelector<HTMLButtonElement>("[data-retry]")!;
  const previous = dialog.querySelector<HTMLButtonElement>("[data-previous]")!;
  const next = dialog.querySelector<HTMLButtonElement>("[data-next]")!;
  let hits: CityPointHit[] = [];
  let page = 0;
  let revision = 0;

  function close() {
    revision++;
    dialog.close();
  }

  async function showPage() {
    const request = ++revision;
    const start = page * citiesPerPage;
    const end = Math.min(start + citiesPerPage, hits.length);
    list.replaceChildren();
    list.scrollTop = 0;
    list.setAttribute("aria-busy", "true");
    summary.textContent = "도시 이름을 불러오는 중…";
    retry.hidden = true;
    previous.hidden = next.hidden = hits.length <= citiesPerPage;
    previous.disabled = next.disabled = true;

    const cities = await Promise.all(hits.slice(start, end).map(resolve));
    if (request !== revision || !dialog.open) return;

    const descriptions = cities.map((city) => city ? describe(city) : "");
    for (let i = 0; i < cities.length; i++) {
      const city = cities[i];
      if (!city) continue;
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      const title = document.createElement("strong");
      title.textContent = city.name;
      const context = document.createElement("span");
      const duplicate = cities.some((other, index) => index !== i
        && other?.name === city.name && descriptions[index] === descriptions[i]);
      context.textContent = duplicate
        ? [descriptions[i], `지명 ID ${city.geonameId}`].filter(Boolean).join(" · ")
        : descriptions[i];
      button.append(title);
      if (context.textContent) button.append(context);
      button.addEventListener("click", () => {
        close();
        select(Promise.resolve(city));
      });
      row.append(button);
      list.append(row);
    }
    const failed = cities.some((city) => !city);
    const range = hits.length <= citiesPerPage ? `${hits.length}곳` : `${start + 1}–${end} / ${hits.length}곳`;
    summary.textContent = failed ? `${range} 중 일부 도시 이름을 불러오지 못했습니다.` : `가까운 순서 · ${range}`;
    list.setAttribute("aria-busy", "false");
    retry.hidden = !failed;
    previous.disabled = page === 0;
    next.disabled = end === hits.length;
  }

  dialog.querySelector("[data-close]")!.addEventListener("click", close);
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    revision++;
    hits = [];
    list.replaceChildren();
  });
  retry.addEventListener("click", () => void showPage());
  previous.addEventListener("click", () => {
    page--;
    void showPage();
  });
  next.addEventListener("click", () => {
    page++;
    void showPage();
  });

  return {
    pick(candidates: CityPointHit[]) {
      if (candidates.length === 1) {
        select(resolve(candidates[0]));
      } else if (candidates.length > 1) {
        hits = candidates.sort((a, b) => a.distanceSquared - b.distanceSquared || a.geonameId - b.geonameId);
        page = 0;
        dialog.showModal();
        void showPage();
      }
    },
    dispose() {
      close();
      dialog.remove();
    },
  };
}
