# SOLO TICHU (솔로 티츄)

> 광고 없이, 인터넷 없이, 룰 에러 없이 혼자서 쾌적하게 즐기는 **100% 공식 룰 오프라인 티츄 PWA(설치형 웹앱)**
>
> **바로 플레이 (GitHub Pages):** https://singwithgame.github.io/tichu/

| PC / 가로 화면 (14장 1줄 배치) | 스마트폰 세로 화면 (14장 2줄 배치) |
| :---: | :---: |
| ![PC 가로 플레이 화면](./docs/preview-desktop.png) | ![모바일 세로 플레이 화면](./docs/preview-mobile.png) |

---

## 주요 특징

- **100% 티츄 공식 룰 · 1000점 매치 전용**
  - 8장 선배분 → 라지 티츄(+200/-200) → 14장 3장 동시 교환 → 첫 카드 전 스몰 티츄(+100/-100)
  - 모든 공식 족보(싱글·페어·연속 페어·트리플·풀하우스·스트레이트·포카드 폭탄·스트레이트 플러시 폭탄)
  - 특수 카드 공식 룰 완벽 구현: **참새 소원 강제성**(폭탄 포함), **개** 파트너 선 넘김, **봉황** +0.5/와일드카드(폭탄·소원 충족·용 위 금지), **용** 상대 양도
  - 원투 200점, 꼴찌 손패 상대 팀 이관 & 꼴찌 트릭 1등 팀 이관, 1000점 동점 시 연장 라운드
- **공정한 좌석별 AI (입문 · 보통 · 어려움)**
  - 모든 AI는 오직 공개 정보·본인 손패·본인 교환 기억만 사용하며 **내 패를 절대 훔쳐보지 않습니다.**
  - 왼쪽 상대 · 파트너 · 오른쪽 상대의 난이도를 개별 설정할 수 있으며, 원클릭 프리셋(**도전 모드: 파트너 입문 · 상대 어려움** 등)을 제공합니다.
  - '입문' 난이도에서도 상대에게 용·봉황·A·폭탄 조각을 넘기지 않는 기본 상식을 보장합니다.
- **스마트 폭탄 끼어들기**
  - 내 손에 현재 낼 수 있는 폭탄이 있을 때만 상대 플레이 직후 2.8초간 `[폭탄 끼어들기 / 넘기기]` 바가 활성화됩니다.
- **아르누보풍 전체 56장 오리지널 일러스트 & 다크 미니멀 반응형 UI**
  - 깊은 다크 테이블 + 은은한 아이보리 카드 + 4색 유려한 문양(옥·검·탑·별)
  - 특수 카드 4장, 문양별 J·Q·K·A 16종, 2~10 핍 카드 36장, 카드 뒷면까지 전체 57종 WebP 경량화(총 약 0.94MB)
- **완전 오프라인(비행기 모드) 지원 · 자동 저장 · 로컬 전적 · 효과음**
  - 최초 1회 접속 후 모든 코드와 카드 일러스트가 기기에 캐싱되어 인터넷 없이도 실행됩니다.
  - 진행 중인 매치 자동 저장 및 이어하기, 로컬 전적 통계(승률·최고 점수·티츄 성공률·원투 횟수), Web Audio 은은한 효과음(켜기/끄기) 지원

---

## 로컬에서 실행 및 테스트하기

### 사전 준비
- Node.js 20 이상

### 설치 및 실행

```bash
# 의존성 설치
npm install

# 개발 서버 실행
npm run dev

# 프로덕션 PWA 빌드 및 로컬 미리보기 (http://localhost:4173)
npm run build
npm run preview
```

### 자동화 테스트

```bash
# 100% 공식 룰 단위 테스트 + AI 20매치(120+ 라운드) 시뮬레이션
npm test

# 실제 브라우저(PC 가로·모바일 세로·폭탄 끼어들기·오프라인 재실행) E2E 테스트
npm run test:e2e
```

---

## GitHub Pages 무료 배포 및 스마트폰 설치(PWA) 방법

이 프로젝트에는 [GitHub Actions 자동 배포 워크플로우](./.github/workflows/deploy.yml)가 이미 포함되어 있습니다.

### 1. GitHub에 코드 올리기

1. GitHub에서 새 저장소(예: `solo-tichu`, Public 추천)를 생성합니다. (**README / License 추가 체크 해제**)
2. 이 프로젝트 폴더에서 아래 명령어를 순서대로 실행합니다.

```bash
git init -b main
git add .
git commit -m "feat: 솔로 티츄 오프라인 PWA 초기 구현"
git remote add origin https://github.com/singwithgame/tichu.git
git push -u origin main
```

### 2. GitHub Pages 활성화 (최초 1회)

1. GitHub 저장소 상단 **Settings** → 좌측 메뉴 **Pages** 이동
2. **Build and deployment → Source**를 **`GitHub Actions`**로 변경
3. 잠시 후 상단 **Actions** 탭의 배포가 완료되면 `https://singwithgame.github.io/tichu/` 주소가 활성화됩니다.

### 3. 스마트폰 홈 화면에 앱처럼 설치

- **Android (Chrome)**: 배포된 주소 접속 → 우측 상단 메뉴(`⋮`) → **홈 화면에 추가 / 앱 설치**
- **iPhone / iPad (Safari)**: 배포된 주소 접속 → 하단 공유 버튼 → **홈 화면에 추가**

최초 1회 실행 후에는 비행기 모드에서도 광고 없이 오프라인 앱처럼 플레이할 수 있습니다.

---

## 프로젝트 구조

```text
tichu/
├── .github/workflows/deploy.yml   # GitHub Pages 자동 빌드·배포
├── public/
│   ├── cards/                     # 전체 56장 + 뒷면 WebP 카드 이미지 (57종)
│   └── icons/                     # PWA 앱 아이콘 (192px, 512px)
├── src/
│   ├── engine/                    # UI와 분리된 순수 공식 티츄 룰·AI 엔진 및 테스트
│   ├── components/                # 시작 화면, 게임 테이블, 카드, 네이티브 모달, 전적
│   ├── utils/                     # Web Audio 효과음 합성기, 로컬 자동 저장/통계
│   └── styles/global.css          # 다크 미니멀 반응형 디자인 시스템
├── e2e/tichu.spec.ts              # Playwright 브라우저 E2E 테스트
└── scripts/build_deck_images.py   # 전체 57장 덱 이미지 자동 합성 스크립트
```

---

## 라이선스 및 안내

- 소스 코드는 [MIT License](./LICENSE)에 따라 자유롭게 사용할 수 있습니다.
- 본 프로젝트는 개인 학습 및 오프라인 싱글플레이를 위한 비상업적 오픈소스 프로젝트이며, 모든 소스 코드와 카드 일러스트는 오리지널 창작물입니다. *Tichu*는 Urs Hostettler 및 Fata Morgana Spiele의 보드게임입니다.
