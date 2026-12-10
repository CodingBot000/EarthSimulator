"""Generate self-hosted globe assets from the pinned Natural Earth and GeoNames data."""
import io
import json
import math
import struct
from pathlib import Path
from urllib.request import urlopen

import shapefile
from shapely import box, constrained_delaunay_triangles, orient_polygons, make_valid
from shapely.geometry import LineString, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public/assets/earth3d-casual"
SOURCE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.1/10m_physical/"
TILE_SIZE = 15
CELL_SIZE = 3
SCALE = 100_000


def parts(geometry, kind):
    if geometry.is_empty:
        return
    if geometry.geom_type == kind:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for member in geometry.geoms:
            yield from parts(member, kind)


def land_polygons():
    for filename in ("ne_10m_land", "ne_10m_minor_islands"):
        with urlopen(SOURCE + filename + ".shp", timeout=45) as response:
            data = io.BytesIO(response.read())
        with shapefile.Reader(shp=data) as reader:
            for record in reader.iterShapes():
                yield from parts(make_valid(shape(record.__geo_interface__)), "Polygon")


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
            for polygon in parts(unary_union(pieces), "Polygon"):
                for triangle in constrained_delaunay_triangles(polygon).geoms:
                    indices = [vertex(point) for point in orient_polygons(triangle).exterior.coords[:-1]]
                    if len(set(indices)) == 3:
                        triangles.extend(indices)

    for i in sorted(shores.query(extent, predicate="intersects")):
        for segment in parts(shores.geometries[i].intersection(extent), "LineString"):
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


def cities():
    source = json.loads((ROOT / "public/assets/world-globe/data/world-data.json").read_text())
    local_names = {"seoul": "서울", "incheon": "인천", "daejeon": "대전", "daegu": "대구",
                   "busan": "부산", "tokyo": "도쿄", "osaka": "오사카", "beijing": "베이징",
                   "shanghai": "상하이", "taipei": "타이베이"}
    records = []
    for region in source["regions"]:
        for country in region["countries"]:
            for city in country["cities"]:
                records.append({
                    "id": city["id"], "geonameId": city["geonameId"],
                    "name": local_names.get(city["id"], city["name"]["local"]),
                    "latitude": city["latitude"], "longitude": city["longitude"],
                    "major": city["role"] == "capital" or city["id"] == "busan",
                })
    supplemental = json.loads((ROOT / "scripts/earth3d-casual-cities.json").read_text())
    return records + supplemental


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
    (OUTPUT / "cities.json").write_text(json.dumps(cities(), ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"Generated {len(regions)} detail regions")


if __name__ == "__main__":
    main()
