# World map data and artwork

The snapshot is `2026-08-19-ne-5.1.1`. It includes 50 curated countries and 259 cities. The archives contain the original generated `data/world-data.json` and `data/world-geometry-50m.json` from TheyCallItEarth. The JSON records the source filenames, URLs, versions and checksums.

- **GeoNames** supplies city records, WGS84 coordinates, population and administrative metadata. TheyCallItEarth selected a subset, assigned application IDs and map tiers, and formatted the result as JSON. Source coordinates are preserved. When sharing or displaying the data, retain the attribution, license link and indication of changes. The original data comes from the [GeoNames Gazetteer dump](https://download.geonames.org/export/dump/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [GeoNames dump readme](https://download.geonames.org/export/dump/readme.txt).
- **Natural Earth 5.1.1** supplies 1:50m Admin-0 boundaries and label coordinates. The package stores polygon paths projected into its SVG viewBox. The Natural Earth source data is in the public domain and may be redistributed. [Natural Earth terms of use](https://www.naturalearthdata.com/about/terms-of-use/)
- The country and region identifiers are drawn from the curated project data. M49 codes and names follow the [UN M49 overview](https://unstats.un.org/unsd/methodology/m49/overview/) where applicable.

For the UI credit, use “City and administrative data by GeoNames (CC BY 4.0), curated for TheyCallItEarth. Country boundaries by Natural Earth.” Link GeoNames and the license.

| Packaged image | Repository source and provenance | Redistribution |
| --- | --- | --- |
| `world-map.webp` | `public/assets/runtime/maps/world-map.webp`. Processed from `public/assets/generated-source/world-map.png`, generated with the built-in image tool on 2026-08-13 according to `assets-prompts/ASSET_LOG.md`. | Unverified. It has its own provenance and terms, separate from the Natural Earth boundary paths. |
| `world-map-cities-5x2.webp` | `public/assets/runtime/sprites/world-map-cities-5x2.webp`. Added in commit `98d6a11`. The repository records the runtime atlas without an upstream source or license grant. | Unverified. |

The package is private and the repository provides no general redistribution license for the component code. The local archive includes the two images for verification. Confirm applicable permissions before redistribution, and supply cleared images through `assets.backgroundUrl` and `assets.cityAtlasUrl` wherever needed. Both properties are optional. The background uses a 2:1 image over the entire 1000×500 SVG viewBox. Keep the geographic content aligned with the packaged projection bounds. The atlas uses five columns and two rows of 128×160 cells, with frames 0–9 in row-major order and transparency around the artwork.
