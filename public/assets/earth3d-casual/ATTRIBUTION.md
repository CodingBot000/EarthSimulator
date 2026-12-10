# Earth3D_Casual 지도 데이터

## 육지와 해안선

Natural Earth 5.1.1의 1:10m Land와 Minor Islands를 가공했다. 전경용 폴리곤은 단순화했고 확대용 폴리곤은 지역별로 나눴다. 해안선은 원본 폴리곤의 경계에서 추출했다. [원본](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.1/10m_physical) · [퍼블릭 도메인](https://www.naturalearthdata.com/about/terms-of-use/)

## 도시와 정착지

- **GeoNames** `cities500.zip`의 도시·정착지 좌표와 인구, 행정구역 코드, 표준 이름, 시간대를 사용한다. `alternateNamesV2.zip`에서 한국어 이름을 골랐고 `countryInfo.txt`, `admin1CodesASCII.txt`, `admin2Codes.txt`에서 행정구역 이름을 가져왔다. 2026년 12월 11일 받은 자료를 가공하면서 기존 선별 도시의 게임 ID와 좌표를 유지했다. [GeoNames 다운로드](https://download.geonames.org/export/dump/) · [지점 유형](https://www.geonames.org/export/codes.html) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Natural Earth 5.1.1 Populated Places**에서 나라·이름과 가까운 좌표가 일치하는 도시의 지도 표시 등급 및 Wikidata 식별자를 연결했다. [도시 데이터](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/)
- **UN M49**의 ISO 국가·지역 코드로 국가·하위 권역을 연결했다. [UN 통계국 M49](https://unstats.un.org/unsd/methodology/m49/)
- **행정안전부 주민등록인구** 2026년 11월 시군구 자료는 국내 도시 중 같은 행정구역으로 확인된 곳에 표시한다. 주민등록인구와 GeoNames 인구는 각각 출처를 표시한다. [행정안전부 주민등록 인구통계](https://jumin.mois.go.kr/statMonth.do)

## 확대와 표시 등급

지도 위 이름은 1 · 2A · 2B · 3A · 3B · 4단계로 나뉜다. GeoNames 행정 유형과 인구, Natural Earth 도시 등급을 사용한다. 연결된 육지 폴리곤과 좌표를 비교해 섬에 있는 실제 대표 도시를 골라 늦어도 2A부터 표시한다. 점과 이름 표시 배율은 개발계획서에 정리한다. [도시 이름 표시 개발계획](../../../docs/earth3d-casual-display-levels-plan.md)

`cities.json`에는 전경 도시와 지역 파일 목록 및 점 버퍼의 범위가 들어 있다. `city-data/points.bin.gz`는 모든 도시의 구면 좌표와 GeoNames 식별자를 포함한다. 압축 해제한 파일은 좌표 3개씩을 담은 Float32 배열과 식별자를 담은 Uint32 배열 순으로 구성한다. `city-data/reference.json`은 출처별 체크섬·행정구역 이름·집계, `city-data/korea-residents.json`은 별도로 보관한 주민등록인구의 행정구역별 수치다.

## 재생성

Python 환경에 `shapely==2.1.2`와 `pyshp==2.3.1`을 설치한다. 지형은 저장소 루트에서 `python scripts/prepare-earth3d-casual.py`로 갱신한다.

도시를 갱신할 때는 지정 폴더에 GeoNames 파일 5개를 원래 파일명으로 저장한다. Natural Earth 도시 자료의 `.shp`와 `.dbf`는 각각 `places.shp`와 `places.dbf`로, UN M49 영문 사이트는 `m49.html`로 저장한다. 주민등록인구를 포함하려면 행정안전부 월간현황에서 전체 시군구 CSV를 받아 `mois.csv`로 저장한다. `python scripts/prepare-earth3d-casual-cities.py <지정 폴더>`로 표시용 데이터를 재생성한다.
