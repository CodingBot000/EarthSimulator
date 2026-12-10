import type { SimulatorModule } from "../types";
import { mountCasual } from "../earth-casual/mount";
import { createFlatMap } from "./flatMap";
import "./styles.css";

export const mount: SimulatorModule["mount"] = (container) => mountCasual(container, {
  name: "Earth_Casual_2D",
  mapName: "2D 야간 세계지도",
  flat: true,
  createView: createFlatMap,
});
