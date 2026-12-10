# Earth Simulator

메인 화면에서 **Earth3D**를 누르면 3D 지구본이 열립니다. 드래그로 회전하고, PC에서는 마우스 휠이나 지구본 우측 상단의 +·− 버튼으로 배율을 조절합니다. 터치 화면에서는 두 손가락으로 확대·축소합니다. 현재 배율은 선택 정보 패널에 표시합니다. 국가나 도시를 선택하면 지구본에 강조 표시되고 선택 정보에 이름, ID, 위도와 경도가 표시됩니다.

## 실행

Node.js 24 이상 또는 22.13 이상의 22.x에서 실행합니다.

```sh
npm ci
npm run dev
```

Vite가 표시하는 주소를 브라우저로 엽니다. 배포용 파일은 `npm run build`로 생성하며, `dist/`를 정적 서버의 루트나 하위 경로에 둘 수 있습니다.

## 코드와 자산

- [src/main.ts](src/main.ts)의 `simulators` 배열에 버튼 이름과 모듈 로더를 등록합니다. 새 모듈은 [SimulatorModule](src/simulators/types.ts)의 `mount`를 구현합니다. 메인 화면으로 돌아올 때 런처가 세션의 `dispose`를 호출합니다.
- [src/simulators/earth3d.ts](src/simulators/earth3d.ts)가 지구본 로딩, 선택 정보, 오류와 재시도를 연결합니다. 같은 파일의 `zoomLimits`에 초기 배율이자 최소 배율인 1배와 검증용 최대 배율인 16배를 설정합니다.
- [Earth3D 아카이브](vendor/speakworld-world-globe-0.2.0.tgz)를 상대 경로로 설치합니다. 렌더러 소스는 [packages/world-globe](packages/world-globe)에 있으며, `npm run build --prefix packages/world-globe`로 빌드합니다. 렌더러를 수정해 아카이브를 교체할 때는 패키지 버전을 올린 후 `npm pack ./packages/world-globe --pack-destination ./vendor`로 패킹하고 새 파일을 설치합니다. [public/assets/world-globe](public/assets/world-globe)에 텍스처 5개와 지리 데이터 JSON 2개가 들어 있습니다. 데이터 버전은 `2026-08-19-ne-5.1.1`이며 국가 50개와 도시 259개를 포함합니다. [데이터 및 텍스처 출처](public/assets/world-globe/ATTRIBUTION.md)

## 검증 명령

```sh
npm run lint
npm run typecheck
npm run build
```
