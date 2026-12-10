"""Use the same pinned Natural Earth land shapes for the globe and city classification."""

import io
from urllib.request import urlopen

import shapefile
from shapely import make_valid
from shapely.geometry import shape

NATURAL_EARTH_LAND = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.1/10m_physical/"


def geometry_parts(geometry, kind):
    if geometry.is_empty:
        return
    if geometry.geom_type == kind:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for member in geometry.geoms:
            yield from geometry_parts(member, kind)


def land_polygons():
    for filename in ("ne_10m_land", "ne_10m_minor_islands"):
        with urlopen(NATURAL_EARTH_LAND + filename + ".shp", timeout=45) as response:
            data = io.BytesIO(response.read())
        with shapefile.Reader(shp=data) as reader:
            for record in reader.iterShapes():
                yield from geometry_parts(make_valid(shape(record.__geo_interface__)), "Polygon")
