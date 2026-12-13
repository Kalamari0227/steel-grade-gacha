# 스틸 컴패니언 체험판

[공개 게임](https://kalamari0227.github.io/steel-grade-gacha/)은 `게임용` 브랜치의 `game/public/`에서 내보내며 배포 브랜치는 `deploy/game-preview`다.

## 실행

이 폴더에서 `node server.mjs`를 실행하면 `http://127.0.0.1:8779/`에서 `public/`을 제공한다. 실행 자산은 저장소에 포함돼 있다.

`src/`는 체험판 소스, `public/`은 승인 자산과 실행 파일, `qa/`는 검증 코드, `phs-preview/`는 고정 10연 비교판이다. `src/audio/`에는 오케스트라 조율 음악과 재생성 코드가 있다.

`node prepare.mjs`는 로컬 프로젝트의 승인 자료 보관소와 원본 게임 소스의 SHA를 확인해 다시 생성한다. 이 작업에는 프로젝트 루트의 `.omo/artwork/steel-companion-full-art-remake/` 승인 기록이 필요하다. 이미 생성된 `public/`은 이 보관소 없이 실행할 수 있다.

## 1인칭 주행 시험장

[차고](https://kalamari0227.github.io/steel-grade-gacha/#garage)에서 보유 차량을 열고 **1인칭 시험 주행 → 코스 선택 → 출발**을 누른다. 로컬 서버의 [저장 없는 연습용 화면](http://127.0.0.1:8779/dev/cockpit.html)은 임시 차량과 메모리 기록만 사용한다. 이 화면은 공개 배포에 들어가지 않는다.

- 키보드는 ↑ 또는 W로 가속, ↓ 또는 S로 제동, ← → 또는 A·D로 조향한다. Space는 부스트, Esc 또는 P는 일시정지다.
- 터치에서는 자동으로 가속한다. 조작판에서 좌우로 끌어 조향하고 아래로 당겨 제동한다. 위로 튕기거나 부스트 버튼을 누르면 게이지 한 칸을 쓴다. 출발 신호에 맞추면 로켓 출발이 된다.
- 빨간 감속 안내가 뜨면 코너 진입 전에 속도를 줄인다. 계기판에 기어, 속도, 회전수 표시등, 부스트 잔량이 보인다. 엔진음과 바람 소리는 게임의 효과음 설정을 따른다.
- 코스 4개와 v2 기록의 거리 단위, 메달 기준, 소재 판정은 유지한다. 화면과 주행 모델은 구간 하나를 1.4m로 환산한다. 기본 직선에서 초당 60구간은 302.4km/h다.

### 주행 엔진 빌드

`native/drive.rs`가 조향·접지·가감속과 8단 변속을 계산한다. `native/camera.cpp`가 코스의 굽이·경사·카메라 시야각으로 투영한 노면을 공유 메모리에 쓴다. `src/race-circuit.mjs`와 `src/race-cockpit.mjs`가 Canvas 2D로 코스와 운전석을 그린다. 별도 서버 프로세스나 외부 런타임은 필요 없다.

컴파일된 `drive.wasm`을 저장소에 함께 둔다. 네이티브 소스를 수정한 경우 이 폴더에서 아래 순서로 갱신한다. 기본 명령은 wasm32 대상이 있는 Clang을 사용한다. Apple Clang에 이 대상이 없으면 두 번째 줄 대신 `node native/build.mjs --zig`로 uv의 Zig 0.14.1 C++ 컴파일러를 사용한다.

```sh
rustup target add wasm32-unknown-unknown
node native/build.mjs
node prepare.mjs
node --test qa/race-native.test.mjs qa/race-rules.test.mjs qa/race-store.test.mjs
node qa/race-baseline.mjs
```

`prepare.mjs`는 웹 파일과 서비스 워커 검증 목록을 갱신한다. `race-baseline.mjs`는 240회 자동 주행 결과를 기존 기준과 비교하며 기본 실행에서 기준 파일을 수정하지 않는다.

## 검증

저장소 루트에서 `npm ci`로 기존 검증 의존성을 설치한 뒤 이 폴더에서 실행한다.

```sh
node --test qa/engine.test.mjs qa/shipments.test.mjs
../node_modules/.bin/playwright test --config qa/playwright.config.mjs
```

`qa/adapter.test.mjs`는 로컬 승인 자료를 함께 검증한다. `qa/visual-audit.mjs`는 원래 검토 환경의 OMO frontend 스킬을 사용한 시각 검사 도구다.

## Pages 내보내기

`node export-pages.mjs /절대경로/game-preview`로 새로운 배포 디렉터리를 만든다. 실행 파일·승인 자산·PHS 비교판을 복사하고 소스 커밋과 파일별 SHA를 `preview-release.json`에 기록한다. GitHub Pages의 배포 브랜치에 이 디렉터리를 추가한다.

RARE 조율 음악은 3초에 화음이 완성되고, 오디오 출력 시계에 맞춰 PHS를 공개한다. 음원·음소거·스킵·감소모션은 별도로 처리하며, 출하 결과는 기존 경제 명령이 먼저 확정한다.
