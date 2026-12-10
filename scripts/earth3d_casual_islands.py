"""Identify inhabited islands from the globe's full-resolution land shapes."""

from collections import defaultdict
from math import cos, radians

from shapely import STRtree, points, union_all
from shapely.affinity import translate
from shapely.geometry import LineString, Point

from earth3d_casual_land import geometry_parts, land_polygons

# The interiors of the continuous continental landmasses.
MAINLAND_COORDINATES = [(-103, 41), (-62, -12), (10, 50), (100, 45), (24, 22), (133, -24), (0, -82)]
PRECISION = 0.00001


def connect_antimeridian(polygons):
    parents = list(range(len(polygons)))

    def root(index):
        while parents[index] != index:
            parents[index] = parents[parents[index]]
            index = parents[index]
        return index

    west_edge = LineString([(-180, -90), (-180, 90)])
    east_edge = LineString([(180, -90), (180, 90)])
    western, eastern = [], []
    for index, polygon in enumerate(polygons):
        west, _, east, _ = polygon.bounds
        if west <= -180 + PRECISION:
            segment = polygon.intersection(west_edge)
            if segment.length:
                western.append((index, translate(segment, xoff=360)))
        if east >= 180 - PRECISION:
            segment = polygon.intersection(east_edge)
            if segment.length:
                eastern.append((index, segment))
    for west_index, west_segment in western:
        for east_index, east_segment in eastern:
            if west_segment.intersection(east_segment).length > PRECISION:
                parents[root(west_index)] = root(east_index)
    return [root(index) for index in range(len(polygons))]


def land_components(city_coordinates, polygons, mainland_coordinates=MAINLAND_COORDINATES):
    groups = connect_antimeridian(polygons)
    tree = STRtree(polygons)
    mainland = {
        groups[index] for lon, lat in mainland_coordinates
        for index in tree.query(Point(lon, lat), predicate="covered_by")
    }
    city_islands = defaultdict(list)
    matches, matches_land = tree.query(points(city_coordinates), predicate="covered_by")
    for city_index, land_index in zip(matches, matches_land):
        group = groups[land_index]
        if group not in mainland:
            city_islands[group].append(int(city_index))
    areas = defaultdict(float)
    for group, polygon in zip(groups, polygons):
        if group in city_islands:
            areas[group] += polygon.area * cos(radians(polygon.centroid.y)) * 111.195**2
    return [(indices, round(areas[group], 2)) for group, indices in city_islands.items()], len(set(matches))


def island_city_groups(city_coordinates):
    polygons = list(geometry_parts(union_all(list(land_polygons()), grid_size=PRECISION), "Polygon"))
    return land_components(city_coordinates, polygons)
