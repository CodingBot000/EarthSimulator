import type { City } from "../earth3d-casual/cities";

export interface ScreenCity {
  city: City;
  x: number;
  y: number;
  strength: number;
  labelHidden?: boolean;
}

export function createCityLabels(stage: HTMLElement, select: (city: City) => void) {
  const layer = document.createElement("div");
  layer.className = "casual-labels";
  stage.append(layer);
  const nodes = new Map<string, HTMLButtonElement>();
  const measure = document.createElement("canvas").getContext("2d");
  if (measure) measure.font = "600 12.5px system-ui";
  const labelWidths = new WeakMap<City, number>();

  function labelWidth(city: City) {
    const cached = labelWidths.get(city);
    if (cached !== undefined) return cached;
    const value = Math.ceil(measure?.measureText(city.name).width ?? city.name.length * 12.5) + 6;
    labelWidths.set(city, value);
    return value;
  }

  return {
    update(candidates: readonly ScreenCity[], width: number, height: number, statusExpanded: boolean) {
      const placed: { left: number; right: number; y: number }[] = [];
      const active = new Set<string>();
      const statusBottom = statusExpanded ? 96 : 64;

      for (const { city, x, y, strength, labelHidden } of candidates) {
        if (labelHidden || x < 12 || x > width - 12 || y < 12 || y > height - 40) continue;
        if (y < statusBottom && x < Math.min(344, width - 110)) continue;
        if (y < 192 && x > width - 155) continue;

        const span = labelWidth(city);
        const positions = [[x + 7, y], [x - span - 7, y]];
        if (city.islandRepresentative) {
          positions.push([x + 7, y + 13], [x + 7, y - 13],
            [x - span - 7, y + 13], [x - span - 7, y - 13],
            [x - span / 2, y + 20], [x - span / 2, y - 20]);
        }
        const anchor = positions.find(([start, baseline]) =>
          start >= 6 && start + span <= width - 6 && baseline >= 12 && baseline <= height - 40
          && !(baseline < statusBottom && start < Math.min(344, width - 110))
          && !(baseline < 192 && start + span > width - 145)
          && !placed.some((label) => Math.abs(baseline - label.y) < 21
            && start - 7 < label.right && start + span + 7 > label.left));
        if (!anchor) continue;
        const [left, baseline] = anchor;
        active.add(city.id);
        placed.push({ left, right: left + span, y: baseline });
        let label = nodes.get(city.id);
        if (!label) {
          label = document.createElement("button");
          label.type = "button";
          label.className = "casual-city";
          label.textContent = city.name;
          label.dataset.cityId = city.id;
          label.dataset.cityLevel = city.level;
          label.addEventListener("click", (event) => {
            if (event.detail === 0) select(city);
          });
          layer.append(label);
          nodes.set(city.id, label);
        }
        label.dataset.lit = String(strength > 0);
        label.setAttribute("aria-pressed", String(strength === 2));
        label.style.transform = `translate(${Math.round(left - 7)}px, ${Math.round(baseline)}px)`;
      }

      for (const [id, label] of nodes) {
        if (active.has(id)) continue;
        label.remove();
        nodes.delete(id);
      }
    },
    readState: () => [...nodes].map(([id, label]) => ({ id, level: label.dataset.cityLevel })),
    dispose() { layer.remove(); },
  };
}
