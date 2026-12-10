# Earth3D_Casual 지도 데이터

## 육지와 해안선

Natural Earth 5.1.1의 1:10m Land와 Minor Islands를 가공했다. 전경용 폴리곤은 단순화했고, 확대용 폴리곤은 지역별로 나눴다. 해안선은 원본 폴리곤의 경계에서 추출했다. [Natural Earth 원본](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.1/10m_physical) · [퍼블릭 도메인](https://www.naturalearthdata.com/about/terms-of-use/)

## 도시 좌표

GeoNames의 WGS84 좌표를 사용한다. 저장소의 2026-08-19 도시 스냅샷에서 식별자·이름·좌표를 가져왔으며 제주, 후쿠오카, 수바, 아피아를 추가했다. 일부 도시 이름은 한국어로 표시한다. [GeoNames](https://www.geonames.org/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [제주](https://www.geonames.org/1846266/jeju-city.html) · [후쿠오카](https://www.geonames.org/1863967/fukuoka.html) · [수바](https://www.geonames.org/2198148/suva.html) · [아피아](https://www.geonames.org/4035413/apia.html)

## 재생성

저장소 루트에서 Python 환경에 `shapely==2.1.2`와 `pyshp==2.3.1`을 설치한 뒤 `python scripts/prepare-earth3d-casual.py`를 실행한다. 스크립트가 고정된 Natural Earth 원본을 읽고 전경·지역별 바이너리와 도시 JSON을 생성한다.
