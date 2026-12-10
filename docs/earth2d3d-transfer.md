# Earth2D3D 이식 가이드

이 가이드는 EarthSimulator에서 검증한 오버레이를 다른 웹 프로젝트에 연결할 때 필요한 코드, 자산, 초기화 순서를 정리한다. EarthSimulator의 [연동 작업계획서](earth2d3d-integration-plan.md)에서는 실험 화면의 동작과 회귀 검증 기준을 확인할 수 있다.

## 가져갈 파일

코드 경로는 [`src/simulators/earth2d3d/`](../src/simulators/earth2d3d/) 기준이다. 정적 자산 경로는 [`public/assets/earth2d3d/`](../public/assets/earth2d3d/) 기준이다.

| 대상 | 코드 | 정적 자산 | 의존성 |
| --- | --- | --- | --- |
| 공통 | `data/`, `overlays.ts`, `mapRenderer.ts` | `data/`의 JSON 두 개 | 표준 브라우저 API |
| 2D | `map2d.tsx`, `styles.css` | `map2d/` | React와 React DOM 19.2.8, 로컬 `@they-call-it-earth/world-map-2d@0.1.0` 아카이브 |
| 3D | `map3d.ts`, `globe/`, `styles.css` | `globe/` | Three.js 0.186.0 |

두 지도를 함께 쓸 때는 공통 파일에 2D와 3D 파일을 모두 추가한다. 대상 앱이 보기 모드와 오버레이 목록을 소유하며, 각 렌더러의 `mountMap`을 호출한다. EarthSimulator의 실험 화면 `index.ts`에는 버튼, 예제 데이터, 모드 전환과 오류 처리 예제가 있다. 2D 패키지는 [로컬 아카이브](../vendor/they-call-it-earth-world-map-2d-0.1.0.tgz)에서 설치할 수 있다. 코드와 이미지의 공개 재배포 조건은 자산 폴더의 [2D 출처](../public/assets/earth2d3d/map2d/DATA_SOURCES.md)와 [3D 출처](../public/assets/earth2d3d/globe/ATTRIBUTION.md)를 확인한다.

## 초기화와 종료

1. 정적 자산에 접근할 수 있는 절대 `URL`을 만들고 마지막에 `/`를 붙인다. 배포 경로가 `/demo/`라면 자산 URL에도 `/demo/`를 포함한다. 지도 컨테이너에는 너비와 높이를 지정한다. 예를 들어 `styles.css`를 가져오고 컨테이너에 `earth2d3d-stage` 클래스를 지정하면 2:1 비율을 적용한다.
2. `loadWorldData(assetBaseUrl, signal)`로 지리 데이터 두 파일을 검증해 읽는다. 두 뷰가 같은 세션을 쓰면 결과를 재사용한다. 2D·3D 단독 진입이 있는 호스트는 해당 모드의 `mountMap`만 동적으로 가져온다.
3. `mountMap(container, { data, assetBaseUrl, signal, onPoint, onError })`를 호출한다. 2D는 렌더러를 반환하고, 3D는 텍스처를 불러온 뒤 반환하므로 두 경우 모두 `await`로 받을 수 있다. 입력 모드의 `onPoint`는 WGS84 위경도를 전달한다. 초기화 실패는 `try`/`catch`로 받고, 마운트 이후 오류는 `onError`로 받는다. 해당 뷰를 정리한 뒤 새 `AbortSignal`로 다시 마운트할 수 있다.
4. `update(overlays, drawing)`에 현재 마커와 경로를 전달한다. `drawing`이 `true`이면 지도 클릭과 탭으로 위경도를 받는다. 경로 데이터는 `createRoute(id, points)`로 만들고, 변경 시 배열이나 경로 객체를 새로 만들어 전달한다. 두 번째 뷰를 열 때도 최신 목록으로 `update`를 호출한다.
5. 지도 창을 닫을 때 초기화에 사용한 요청을 중단하고 `dispose()`를 호출한다. 여러 뷰가 공유하는 지리 데이터는 세션 전체가 끝날 때만 중단한다.

## 이식 완료 확인

2D 전용, 3D 전용, 2D·3D 동시 사용용 임시 프로젝트를 각각 만들고 이 가이드의 파일과 의존성으로 설치·빌드했다. 각 하위 URL에서 오버레이 표시, 자산 로딩, 지도 종료를 Chromium으로 확인했다.

- 2D 단독과 3D 단독에서 각 지도와 오버레이가 표시되고 반대쪽 렌더러와 이미지가 요청되지 않는지 확인한다.
- 두 지도에 마커 한 개와 경로 한 개를 그린 뒤, 늦게 연 지도에도 표시되는지 확인한다.
- 대상 프로젝트가 사용하는 하위 배포 경로에서 JSON과 텍스처가 로드되는지, 화면 종료와 재진입 후 캔버스나 이벤트가 중복되지 않는지 확인한다.
