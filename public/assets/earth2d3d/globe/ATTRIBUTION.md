# World Globe Third-Party Assets

SpeakWorld의 Region 지구본은 Unity 프로젝트에 보관된 승인 원본을 읽기 전용으로 복사해 1K WebP와 JSON으로 파생했다. 외부 사이트에서 리소스를 다시 내려받지 않았다.

## 지표 텍스처 — NASA Blue Marble: Next Generation

- 출처: NASA Earth Observatory, Blue Marble: Next Generation, July 2004
- 원본 안내: <https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/>
- NASA 미디어 사용 지침: <https://www.nasa.gov/nasa-brand-center/images-and-media/>
- 사용 조건: NASA 출처를 표시하며 NASA의 보증 또는 제휴를 암시하지 않는다.
- Unity 보관 원본: `earth-day-nasa-july-16k.png`
- 원본 SHA-256: `e3d5ea304a4c342c6d1e8824be9f06b0a070c032c0cd026921efef7cc0ea1730`
- 배포 파생 파일: `earth-day-1k.webp`

Unity 보관 원본은 NASA의 21600×10800 전 지구 합성 JPEG를 16384×8192로 결정적 리사이즈한 파일이다. AI 생성, crop, 회전 또는 지리적 재배치를 하지 않았다.

## 보조 텍스처 — Solar System Scope / INOVE

구름, 노멀, 바다 마스크와 별 텍스처는 NASA 영상 및 고도 데이터를 기반으로 Solar System Scope / INOVE가 제작했으며 CC BY 4.0으로 제공된다.

- 출처: <https://www.solarsystemscope.com/textures/>
- 라이선스: [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/)

| 원본 | 원본 SHA-256 | 배포 파생 파일 |
| --- | --- | --- |
| `8k_earth_clouds.jpg` | `c792eca228989d36ebb45d3ea6ff1198be5e21a25d70d2fbcb2124ffd14ba7f5` | `earth-clouds-1k.webp` |
| `8k_earth_normal_map.tif` | `79d6dbbde340c653f435f5a012c026a9bed94bdcfd9714e77885f4cba046635a` | `earth-normal-1k.webp` |
| `8k_earth_specular_map.tif` | `194e67ef7f14dd50b402a1a6f8c7ed55810e16515b95f7736091951efe8dc3fb` | `earth-ocean-mask-1k.webp` |
| `2k_stars.jpg` | `d19468ddf451851dfa74bfd85637f43533200631319ffa90cc822d4049eee604` | `stars-1k.webp` |

## 도시 데이터 — GeoNames

- 데이터셋: GeoNames `cities15000`, `countryInfo`, `admin1CodesASCII`
- snapshot: `2026-08-19`
- 출처: <https://download.geonames.org/export/dump/>
- 라이선스: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 배포 파일: `world-data.json`
- Unity 원본/배포 파일 SHA-256: `b22eb03d835c5309bc193a626b7b51f1321654dd68916bc9dd0530aafcaeab9b`

## 국가 경계 — Natural Earth

- 데이터셋: Natural Earth 5.1.1, 1:50m Admin 0 Countries 및 Boundary Lines Land
- 출처: <https://www.naturalearthdata.com/downloads/50m-cultural-vectors/>
- 라이선스: Public Domain
- 배포 파일: `world-geometry-50m.json`
- Unity 원본/배포 파일 SHA-256: `d7d5f993fe502fce566ee97815439bcd9b58d61d4c5cbd427a965d3c97f5eb5e`

## 배포 파생물

텍스처 5개는 `sharp 0.35.4`로 1024×512 WebP를 생성했다. 실제 산출물의 파일 크기, SHA-256, color space와 source SHA-256은 `public/assets/world-globe/assets-manifest.json`을 기준으로 한다. 제작용 고해상도 원본과 로컬 source manifest는 Git 및 배포에서 제외된다.
