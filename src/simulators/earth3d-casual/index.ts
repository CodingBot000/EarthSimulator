import type { SimulatorModule } from "../types";
import { mountCasual } from "../earth-casual/mount";
import { createGlobe } from "./globe";

export const mount: SimulatorModule["mount"] = (container) => mountCasual(container, {
  name: "Earth3D_Casual",
  mapName: "3D 야간 지구본",
  createView: createGlobe,
});
