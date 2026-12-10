import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { markerColor, routeColor, type Overlays } from "../overlays";
import { geographicToCartesian } from "./coordinates/geographicCoordinates.js";

export function createOverlayLayer() {
  const group = new THREE.Group();
  const markers = new THREE.Group();
  const routes = new THREE.Group();
  const draft = new THREE.Group();
  group.add(markers, routes, draft);

  const markerGeometry = new THREE.SphereGeometry(0.017, 12, 8);
  const waypointGeometry = new THREE.SphereGeometry(0.011, 10, 6);
  const markerMaterial = new THREE.MeshBasicMaterial({ color: markerColor, toneMapped: false });
  const waypointMaterial = new THREE.MeshBasicMaterial({ color: routeColor, toneMapped: false });
  const routeMaterial = new LineMaterial({ color: routeColor, linewidth: 2.5, alphaToCoverage: true, toneMapped: false });
  let current: Overlays | undefined;

  function clearLines(layer: THREE.Group) {
    for (const object of layer.children) {
      if (object instanceof Line2) object.geometry.dispose();
    }
    layer.clear();
  }

  function drawRoute(route: Overlays["routes"][number], layer: THREE.Group) {
    for (const segment of route.segments) {
      const points = segment.flatMap((point) => geographicToCartesian(point, 1.019).toArray());
      layer.add(new Line2(new LineGeometry().setPositions(points), routeMaterial));
    }
  }

  return {
    group,
    update(next: Overlays) {
      if (current?.markers !== next.markers) {
        markers.clear();
        for (const { id, coordinate } of next.markers) {
          const marker = new THREE.Mesh(markerGeometry, markerMaterial);
          marker.name = String(id);
          marker.position.copy(geographicToCartesian(coordinate, 1.036));
          markers.add(marker);
        }
      }
      if (current?.routes !== next.routes) {
        clearLines(routes);
        for (const route of next.routes) drawRoute(route, routes);
      }
      if (current?.draft !== next.draft) {
        clearLines(draft);
        if (next.draft) {
          drawRoute(next.draft, draft);
          for (const point of next.draft.points) {
            const waypoint = new THREE.Mesh(waypointGeometry, waypointMaterial);
            waypoint.position.copy(geographicToCartesian(point, 1.025));
            draft.add(waypoint);
          }
        }
      }
      current = next;
    },
    readState: () => ({ markerCount: markers.children.length, routeSegments: routes.children.length }),
    dispose() {
      group.removeFromParent();
      clearLines(routes);
      clearLines(draft);
      markers.clear();
      markerGeometry.dispose();
      waypointGeometry.dispose();
      markerMaterial.dispose();
      waypointMaterial.dispose();
      routeMaterial.dispose();
    },
  };
}
