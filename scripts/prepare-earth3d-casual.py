"""Generate self-hosted globe assets from the pinned Natural Earth data."""
import json
import math
import struct
from pathlib import Path

from shapely import box, constrained_delaunay_triangles, orient_polygons
from shapely.geometry import LineString
from shapely.ops import unary_union
from shapely.strtree import STRtree

from earth3d_casual_land import geometry_parts, land_polygons

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public/assets/earth3d-casual"
TILE_SIZE = 15
CELL_SIZE = 3
SCALE = 100_000


def index_geometry(polygons):
    land = list(polygons)
    shores = []
    for polygon in land:
        for ring in (polygon.exterior, *polygon.interiors):
            # Split the source rings for spatial queries while retaining the actual coast.
            coords = list(ring.coords)
            for start in range(0, len(coords) - 1, 96):
                shores.append(LineString(coords[start:start + 97]))
    return STRtree(land), STRtree(shores)


def tile_bytes(west, south, indexes):
    land, shores = indexes
    extent = box(west, south, west + TILE_SIZE, south + TILE_SIZE)
    vertices = {}
    triangles, coast = [], []

    def vertex(coordinate):
        x, y = coordinate
        point = (round(x * SCALE), round(y * SCALE))
        if point not in vertices:
            vertices[point] = len(vertices)
        return vertices[point]

    for x in range(west, west + TILE_SIZE, CELL_SIZE):
        for y in range(south, south + TILE_SIZE, CELL_SIZE):
            cell = box(x, y, x + CELL_SIZE, y + CELL_SIZE)
            pieces = [land.geometries[i].intersection(cell) for i in sorted(land.query(cell, predicate="intersects"))]
            if not pieces:
                continue
            # The two source layers can overlap along a few island edges.
            for polygon in geometry_parts(unary_union(pieces), "Polygon"):
                for triangle in constrained_delaunay_triangles(polygon).geoms:
                    indices = [vertex(point) for point in orient_polygons(triangle).exterior.coords[:-1]]
                    if len(set(indices)) == 3:
                        triangles.extend(indices)

    for i in sorted(shores.query(extent, predicate="intersects")):
        for segment in geometry_parts(shores.geometries[i].intersection(extent), "LineString"):
            coords = list(segment.coords)
            for (x1, y1), (x2, y2) in zip(coords, coords[1:]):
                # The source polygon closure at the antimeridian is not a shoreline.
                if abs(x1) == abs(x2) == 180 or y1 == y2 == -90:
                    continue
                steps = max(1, math.ceil(max(abs(x2 - x1), abs(y2 - y1))))
                previous = vertex((x1, y1))
                for step in range(1, steps + 1):
                    t = step / steps
                    current = vertex((x1 + (x2 - x1) * t, y1 + (y2 - y1) * t))
                    if current != previous:
                        coast.extend((previous, current))
                    previous = current

    if not triangles and not coast:
        return b""
    return b"".join((
        struct.pack("<3I", len(vertices), len(triangles), len(coast)),
        b"".join(struct.pack("<2i", *point) for point in vertices),
        struct.pack(f"<{len(triangles)}I", *triangles),
        struct.pack(f"<{len(coast)}I", *coast),
    ))


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (OUTPUT / "regions").mkdir(exist_ok=True)
    polygons = list(land_polygons())
    detail = index_geometry(polygons)
    overview = index_geometry(p.simplify(0.16, preserve_topology=True) for p in polygons if p.area >= 0.02)
    regions = []
    with (OUTPUT / "overview.bin").open("wb") as world:
        for south in range(-90, 90, TILE_SIZE):
            for west in range(-180, 180, TILE_SIZE):
                key = f"{west}_{south}"
                close = tile_bytes(west, south, detail)
                if not close:
                    continue
                (OUTPUT / "regions" / f"{key}.bin").write_bytes(close)
                base = tile_bytes(west, south, overview)
                regions.append({"id": key, "west": west, "south": south, "offset": world.tell(), "length": len(base)})
                world.write(base)
    (OUTPUT / "regions.json").write_text(json.dumps(regions, separators=(",", ":")) + "\n")
    print(f"Generated {len(regions)} detail regions")


if __name__ == "__main__":
    main()
