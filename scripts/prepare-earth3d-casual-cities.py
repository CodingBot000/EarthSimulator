"""Build the globe's city index and zoom-dependent tiles from public data snapshots."""
import argparse
import csv
import gzip
import hashlib
import html
import json
import math
import re
import struct
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

import shapefile

from earth3d_casual_islands import island_city_groups
from earth3d_casual_land import NATURAL_EARTH_LAND

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public/assets/earth3d-casual"
ACTIVE_CODES = {"PPL", "PPLC", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLA5", "PPLL", "PPLF", "PPLG"}
REGIONAL_TILE_SIZE = 15
LOCAL_TILE_SIZE = 5
KOREAN_NAMES = {
    "seoul": "서울", "incheon": "인천", "daejeon": "대전", "daegu": "대구", "busan": "부산",
    "tokyo": "도쿄", "osaka": "오사카", "beijing": "베이징", "shanghai": "상하이", "taipei": "타이베이",
    "jeju": "제주", "fukuoka": "후쿠오카",
}
KOREAN_MAP_NAMES = {
    1833747: "울산", 1835553: "수원", 1840379: "남원", 1840982: "무안", 1841811: "광주",
    1842025: "군산", 1845457: "전주", 1845604: "청주", 1846326: "창원", 6621166: "서귀포",
    10630007: "쓰시마",
}
HANGUL = re.compile("[가-힣]")
KOREAN_PROVINCES = {
    "01": "제주", "03": "전북", "05": "충청북도", "06": "강원", "10": "부산", "11": "서울",
    "12": "인천", "13": "경기도", "14": "경상북도", "15": "대구", "16": "전남광주통합특별시",
    "17": "충청남도", "19": "대전", "20": "경상남도", "21": "울산", "22": "세종",
}


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def checksum(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def columns(path):
    return (line.split("\t") for line in path.read_text(encoding="utf-8-sig").splitlines()
            if line and not line.startswith("#"))


def m49_groups(path):
    page = path.read_text(encoding="utf-8")
    table = page.split('id="GeoGroupsENG"', 1)[1].split("</table>", 1)[0]
    labels = {}
    countries = {}
    for attrs, cells in re.findall(r"<tr\b([^>]*)>(.*?)</tr>", table, re.S):
        match = re.search(r'data-tt-id="(\d{3})"', attrs)
        if not match:
            continue
        code = match[1]
        parent = re.search(r'data-tt-parent-id="(\d{3})"', attrs)
        name, _, alpha3 = [html.unescape(value.strip()) for value in re.findall(r"<td\b[^>]*>(.*?)</td>", cells, re.S)[:3]]
        if alpha3:
            countries[alpha3] = [code, parent[1]]
        else:
            labels[code] = [name, parent[1] if parent else None]
    if countries.get("KOR") != ["410", "030"] or len(countries) < 230:
        raise ValueError("Unexpected UN M49 geographic table")
    return countries, labels


def city_rows(path):
    with ZipFile(path) as archive, archive.open("cities500.txt") as source:
        return {int(fields[0]): fields for raw in source
                if (fields := raw.decode("utf-8").rstrip("\r\n").split("\t"))[7] in ACTIVE_CODES}


def korean_names(path, rows):
    names = {}
    with ZipFile(path) as archive, archive.open("alternateNamesV2.txt") as source:
        for raw in source:
            values = raw.split(b"\t")
            if values[2] != b"ko" or int(values[1]) not in rows or any(v.strip() == b"1" for v in values[6:8]):
                continue
            city_id = int(values[1])
            value = values[3].decode("utf-8")
            if not HANGUL.search(value):
                continue
            priority = (values[4] != b"1", values[5] == b"1", len(value), value)
            if city_id not in names or priority < names[city_id][0]:
                names[city_id] = priority, value
    for city_id, row in rows.items():
        if city_id in names:
            continue
        alternate = next((name for name in [row[1], *row[3].split(",")] if HANGUL.search(name)), "")
        if alternate:
            names[city_id] = (), alternate
    return {city_id: value for city_id, (_, value) in names.items()}


def normalize(name):
    text = unicodedata.normalize("NFKD", name.casefold())
    text = re.sub(r"[-\s]+(?:city|si)$", "", text)
    return "".join(char for char in text if char.isalnum())


def natural_earth_matches(source, rows, countries):
    fields = ["NAME", "NAMEASCII", "NAMEALT", "ISO_A2", "ADM0_A3", "LATITUDE", "LONGITUDE", "SCALERANK", "WIKIDATAID"]
    locations = defaultdict(list)
    for city_id, row in rows.items():
        longitude, latitude = float(row[5]), float(row[4])
        locations[(row[8], math.floor(longitude), math.floor(latitude))].append(city_id)
    alpha2 = {value[0]: name for name, value in countries.items()}
    matches = {}
    with shapefile.Reader(shp=str(source / "places.shp"), dbf=str(source / "places.dbf"), encodingErrors="replace") as reader:
        for record in reader.iterRecords(fields=fields):
            name, ascii_name, aliases, country, a3, latitude, longitude, rank, wiki_id = (record[field] for field in fields)
            country = country if country in countries else alpha2.get(a3)
            names = {normalize(text) for text in [name, ascii_name, *aliases.split("|")] if text}
            if not country or not names:
                continue
            x, y = math.floor(longitude), math.floor(latitude)
            nearby = (city_id for i in range(x - 1, x + 2) for j in range(y - 1, y + 2)
                      for city_id in locations[(country, i, j)])
            candidates = []
            for city_id in nearby:
                row = rows[city_id]
                distance = math.hypot((float(row[5]) - longitude) * math.cos(math.radians(latitude)), float(row[4]) - latitude)
                if distance <= 0.25 and any(normalize(v) in names for v in (row[1], row[2], *row[3].split(",")) if v):
                    candidates.append((distance, city_id))
            if candidates:
                distance, city_id = min(candidates)
                if city_id not in matches or distance < matches[city_id][0]:
                    matches[city_id] = distance, rank, wiki_id
    return matches


def curated_cities():
    source = json.loads((ASSETS.parent / "world-globe/data/world-data.json").read_text())
    cities = [city for region in source["regions"] for country in region["countries"] for city in country["cities"]]
    return {c["geonameId"]: c for c in cities + json.loads((ROOT / "scripts/earth3d-casual-cities.json").read_text())}


def tile_key(lon, lat, size):
    x = min(360 // size - 1, math.floor((lon + 180) / size))
    y = min(180 // size - 1, math.floor((lat + 90) / size))
    return f"{x * size - 180}_{y * size - 90}"


def municipality_name(name):
    return re.sub(r"(?:특별자치시|광역시|특별시|시|군)$", "", name)


def resident_population(feature, country, province, name, population_by_area):
    prefix = KOREAN_PROVINCES.get(province)
    if country != "KR" or not prefix or feature not in ("PPLC", "PPLA", "PPLA2"):
        return None
    for area, population in population_by_area.items():
        parts = area.split()
        if len(parts) <= 2 and parts[0].startswith(prefix) and municipality_name(parts[-1]) == municipality_name(name):
            return population
    return None


def display_level(base_tier, population, rank):
    if base_tier == 1:
        return "1"
    if base_tier == 2:
        return "2A" if population >= 1_000_000 or (rank is not None and rank <= 4) else "2B"
    if base_tier == 3:
        return "3A" if population >= 150_000 or (rank is not None and rank <= 7) else "3B"
    return "4"


def promote_islands(records):
    islands, matched_count = island_city_groups([(row[2], row[3]) for row in records])
    order = {"1": 1, "2A": 2, "2B": 3, "3A": 4, "3B": 5, "4": 6}
    representatives = []
    for island, area in islands:
        region = [records[index] for index in island]
        representative = min(region, key=lambda row: (
            order[row[4]], row[6] if row[6] is not None else 99, -row[5], row[7]
        ))
        if representative[4] != "1":
            representative[4] = "2A"
        while len(representative) < 16:
            representative.append(None)
        representative.extend([True, area])
        representatives.append(representative[7])
    return representatives, matched_count


def write_point_buffer(path, records):
    tiles = defaultdict(list)
    for row in records:
        tiles[tile_key(row[2], row[3], LOCAL_TILE_SIZE)].append(row)
    data = bytearray(len(records) * 16)
    ranges = []
    index = 0
    for key, rows in sorted(tiles.items()):
        ranges.append([key, index, len(rows)])
        for row in rows:
            lon, lat = math.radians(row[2]), math.radians(row[3])
            cos_lat = math.cos(lat)
            radius = 1.002
            struct.pack_into("<3f", data, index * 12, radius * cos_lat * math.sin(lon),
                             radius * math.sin(lat), radius * cos_lat * math.cos(lon))
            group = 0 if row[4] == "1" else 2 if row[4] == "4" else 1
            if not 0 < row[7] < 1 << 30:
                raise ValueError(f"GeoNames ID cannot be encoded: {row[7]}")
            struct.pack_into("<I", data, len(records) * 12 + index * 4, row[7] | (group << 30))
            index += 1
    path.write_bytes(gzip.compress(data, mtime=0))
    return {"count": len(records), "tiles": ranges}


def write_city_tiles(directory, group, tiles):
    folder = directory / group
    folder.mkdir(parents=True, exist_ok=True)
    for key, rows in sorted(tiles.items()):
        dump(folder / f"{key}.json", rows)
    for stale in folder.glob("*.json"):
        if re.fullmatch(r"-?\d+_-?\d+", stale.stem) and stale.stem not in tiles:
            stale.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    args = parser.parse_args()
    source = args.sources
    files = ("cities500.zip", "alternateNamesV2.zip", "countryInfo.txt", "admin1CodesASCII.txt",
             "admin2Codes.txt", "places.shp", "places.dbf", "m49.html")
    country_base = {row[0]: [row[1], row[4], row[8]] for row in columns(source / "countryInfo.txt")}
    m49, regions = m49_groups(source / "m49.html")
    countries = {code: [*row, *m49.get(row[0], [None, None])] for code, row in country_base.items()}
    admin1 = {row[0]: row[1] for row in columns(source / "admin1CodesASCII.txt")}
    admin2 = {row[0]: row[1] for row in columns(source / "admin2Codes.txt")}
    rows = city_rows(source / "cities500.zip")
    names = korean_names(source / "alternateNamesV2.zip", rows)
    ne_matches = natural_earth_matches(source, rows, countries)
    curated = curated_cities()
    if curated.keys() - rows.keys():
        raise ValueError(f"Curated GeoNames IDs missing from source: {sorted(curated.keys() - rows.keys())}")
    records = []
    used_admin = set()
    residents = {}
    month = None
    resident_matches = 0
    if (source / "mois.csv").is_file():
        with (source / "mois.csv").open(encoding="cp949", newline="") as file:
            reader = csv.reader(file)
            month = re.search(r"(\d{4}년\d{2}월)", next(reader)[1])[1]
            for label, total, *_ in reader:
                region = re.sub(r"\s*\(\d+\)\s*$", "", label)
                if region and total:
                    residents[region] = int(total.replace(",", ""))
        dump(ASSETS / "city-data/korea-residents.json", {"month": month, "population": residents})
    for city_id, row in rows.items():
        previous = curated.get(city_id)
        _, rank, wiki = ne_matches.get(city_id, (None, None, None))
        feature, country, province, district = row[7:9] + row[10:12]
        population = int(row[14] or 0)
        if feature == "PPLC" or (rank is not None and rank <= 2):
            tier = 1
        elif feature == "PPLA" or (rank is not None and rank <= 5):
            tier = 2
        elif feature == "PPLA2" or population >= 30000 or rank is not None:
            tier = 3
        else:
            tier = 4
        if previous:
            tier = min(tier, 3)
        city = previous["id"] if previous else str(city_id)
        lon = previous["longitude"] if previous else float(row[5])
        lat = previous["latitude"] if previous else float(row[4])
        korean = KOREAN_MAP_NAMES.get(city_id) or KOREAN_NAMES.get(city) or names.get(city_id, "")
        name = korean or row[1]
        registered = resident_population(feature, country, province, name, residents)
        if registered is not None:
            resident_matches += 1
        used_admin.add(f"{country}.{province}")
        used_admin.add(f"{country}.{province}.{district}")
        record = [city, name, lon, lat, display_level(tier, population, rank), population, rank,
                  city_id, country, province, district, feature, row[17]]
        if korean or wiki or registered is not None:
            record.extend([row[1] if korean else None, wiki])
        if registered is not None:
            record.append(registered)
        records.append(record)

    representatives, matched_land_count = promote_islands(records)
    world, regional, local = [], defaultdict(list), defaultdict(list)
    count_levels, count_korea = Counter(), Counter()
    for row in records:
        lon, lat, level, country = row[2], row[3], row[4], row[8]
        count_levels[level] += 1
        if country == "KR":
            count_korea[level] += 1
        if level == "1":
            world.append(row)
        elif level == "4":
            local[tile_key(lon, lat, LOCAL_TILE_SIZE)].append(row)
        else:
            regional[tile_key(lon, lat, REGIONAL_TILE_SIZE)].append(row)

    directory = ASSETS / "city-data"
    for group, tiles in [("regional", regional), ("local", local)]:
        write_city_tiles(directory, group, tiles)
    point_index = write_point_buffer(directory / "points.bin.gz", records)
    dump(ASSETS / "cities.json", {
        "overview": world, "regional": sorted(regional), "local": sorted(local), "points": point_index,
        "subregions": {code: [row[-1], regions[row[-1]][0]] for code, row in countries.items() if row[-1]},
        "residentMonth": month,
    })
    dump(directory / "reference.json", {
        "countries": countries, "regions": regions,
        "admin1": {key: value for key, value in admin1.items() if key in used_admin},
        "admin2": {key: value for key, value in admin2.items() if key in used_admin},
        "counts": {"world": count_levels, "KR": count_korea, "naturalEarthMatches": len(ne_matches),
                   "islandRepresentatives": len(representatives), "matchedLand": matched_land_count,
                   "koreanNames": len(names), "residentAreas": len(residents), "residentMatches": resident_matches},
        "islandSource": NATURAL_EARTH_LAND,
        "sources": {name: checksum(source / name) for name in
                    [*files, *(["mois.csv"] if residents else [])]},
    })
    print(f"{sum(count_levels.values())} cities, {sum(count_korea.values())} KR, "
          f"{len(regional)} regional tiles, {len(local)} local tiles, {len(ne_matches)} Natural Earth matches, "
          f"{len(names)} Korean names, {resident_matches} city matches to {len(residents)} MOIS areas.")


if __name__ == "__main__":
    (ASSETS / "city-data").mkdir(exist_ok=True)
    main()
