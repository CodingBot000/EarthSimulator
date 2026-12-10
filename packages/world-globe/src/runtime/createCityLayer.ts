import * as THREE from "three";
import type { CityData } from "../types/worldData.js";
import { geographicToCartesian } from "./coordinates/geographicCoordinates.js";

export interface CityLayer {
  mesh: THREE.InstancedMesh;
  cityIds: string[];
  updateMarkerScale(scale: number): void;
  updateSelection(cityId: string | null): void;
}

export const createCityLayer = (cities: CityData[]): CityLayer => {
  const geometry = new THREE.SphereGeometry(0.009, 8, 6);
  const material = new THREE.MeshBasicMaterial({
    color: 0xe8c477,
    toneMapped: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, cities.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const selectedMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.017, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x41d9c1, toneMapped: false }),
  );
  selectedMarker.name = "selectedCityMarker";
  selectedMarker.visible = false;
  selectedMarker.renderOrder = 4;
  mesh.add(selectedMarker);
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const size = new THREE.Vector3();
  const cityIds = cities.map((city) => city.id);
  const markers = cities.map((city) => ({
    position: geographicToCartesian(city, 1, 0.018),
    scale: (city.mapTier ?? 2) <= 1 ? 1.14 : 0.88,
  }));

  const updateMarkerScale = (scale: number) => {
    markers.forEach((marker, index) => {
      matrix.compose(marker.position, rotation, size.setScalar(marker.scale * scale));
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = null;
    selectedMarker.scale.setScalar(scale);
  };

  const updateSelection = (selectedCityId: string | null) => {
    const selectedCity = selectedCityId ? cities.find((city) => city.id === selectedCityId) : null;
    selectedMarker.visible = Boolean(selectedCity);
    if (selectedCity) selectedMarker.position.copy(geographicToCartesian(selectedCity, 1, 0.024));
  };

  mesh.name = "cityLayer";
  mesh.renderOrder = 3;
  return { mesh, cityIds, updateMarkerScale, updateSelection };
};
