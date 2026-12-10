import * as THREE from "three";
import type { WorldGeometryData } from "../types/worldData.js";

const CANVAS_WIDTH = 1024;
const CANVAS_HEIGHT = 512;

export interface CountryOverlayLayer {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  texture: THREE.CanvasTexture;
  updateSelection(countryId: string | null): void;
  updateZoom(zoom: number): void;
}

export const createCountryOverlay = (
  geometry: THREE.BufferGeometry,
  worldGeometry: WorldGeometryData,
): CountryOverlayLayer => {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("국가 경계 Canvas 2D context를 생성하지 못했습니다.");

  const paths = new Map(worldGeometry.countries.map((country) => [country.id, new Path2D(country.path)]));
  const { x, y, width, height } = worldGeometry.contentBounds;
  const scaleX = CANVAS_WIDTH / width;
  const scaleY = CANVAS_HEIGHT / height;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  let selectedCountryId: string | null = null;
  let outlineScale = 1;

  const redraw = () => {
    context.resetTransform();
    context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    context.setTransform(scaleX, 0, 0, scaleY, -x * scaleX, -y * scaleY);
    context.lineJoin = "round";
    context.lineCap = "round";

    const selectedPath = selectedCountryId ? paths.get(selectedCountryId) : undefined;
    if (selectedPath) {
      context.fillStyle = "rgba(65, 217, 193, 0.24)";
      context.fill(selectedPath, "nonzero");
    }

    context.strokeStyle = "rgba(244, 220, 160, 0.68)";
    context.lineWidth = 0.7 * outlineScale;
    for (const path of paths.values()) context.stroke(path);

    if (selectedPath) {
      context.strokeStyle = "rgba(98, 255, 229, 0.98)";
      context.lineWidth = 2.1 * outlineScale;
      context.shadowColor = "rgba(65, 217, 193, 0.9)";
      context.shadowBlur = 4 * outlineScale;
      context.stroke(selectedPath);
      context.shadowBlur = 0;
    }
    texture.needsUpdate = true;
  };

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "countryOverlay";
  mesh.scale.setScalar(1.0015);
  mesh.renderOrder = 2;
  redraw();

  return {
    mesh,
    texture,
    updateSelection(countryId) {
      if (selectedCountryId === countryId) return;
      selectedCountryId = countryId;
      redraw();
    },
    updateZoom(zoom) {
      // Redraw only when the zoom crosses a power of two.
      const scale = 2 ** -Math.floor(Math.log2(Math.max(1, zoom)));
      if (outlineScale === scale) return;
      outlineScale = scale;
      redraw();
    },
  };
};
