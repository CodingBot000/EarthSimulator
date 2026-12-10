import type { City } from "../earth3d-casual/cities";

export function createConnections(
  launch: (from: City, to: City, now: number, arrival: () => void) => void,
  onStatus: (message: string, completed: number, city?: City) => void,
  invalidate: () => void,
) {
  const routes = new Set<string>();
  const lit = new Map<string, City>();
  let selected: City | undefined;
  let lastRoute: { from: string; to: string } | undefined;
  let finished = 0;
  let disposed = false;
  let selectionQueue = Promise.resolve();

  function select(city: City) {
    if (!selected) {
      selected = city;
      onStatus(`${city.name}에서 이어갈 도시를 선택하세요.`, finished, city);
    } else if (selected.id === city.id) {
      selected = undefined;
      onStatus("출발 도시를 선택하세요.", finished);
    } else {
      const from = selected;
      const key = [from.id, city.id].sort().join(":");
      selected = undefined;
      lit.set(from.id, from);
      if (routes.has(key)) {
        onStatus("이미 이어진 도시입니다. 다른 연결을 만들어 보세요.", finished);
      } else {
        routes.add(key);
        lastRoute = { from: from.id, to: city.id };
        launch(from, city, performance.now(), () => {
          finished++;
          lit.set(city.id, city);
          onStatus(selected ? `${selected.name}에서 이어갈 도시를 선택하세요.` : `${city.name}에 빛이 도착했습니다.`, finished, selected ?? city);
        });
        onStatus(`${from.name} → ${city.name}에 빛을 보내는 중`, finished, city);
      }
    }
    invalidate();
  }

  return {
    get selected() { return selected; },
    lit,
    queueSelection(city: Promise<City | undefined>) {
      selectionQueue = selectionQueue.then(async () => {
        const resolved = await city;
        if (disposed) return;
        if (resolved) select(resolved);
        else onStatus("도시 정보를 읽지 못했습니다. 점을 다시 눌러 주세요.", finished, selected);
      });
    },
    readState: () => ({ selected: selected?.id ?? null, lastRoute, finished, active: routes.size - finished }),
    dispose() { disposed = true; },
  };
}
