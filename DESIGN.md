---
name: Danchu Research Workspace
description: 비임상 시험의 요청과 견적 비교를 위한 차분한 연구 워크스페이스
colors:
  primary: "#1b1b19"
  primary-deep: "#33332f"
  accent: "#edef5c"
  accent-tint: "#f5f6b4"
  accent-line: "#e4e58e"
  background: "#f4f4f0"
  surface: "#fbfbf8"
  text: "#1b1b19"
  secondary: "#61615c"
  border: "#d9d9d3"
  dark-primary: "#efefea"
  dark-background: "#191916"
  dark-surface: "#222220"
typography:
  display:
    fontFamily: "Host Grotesk, Pretendard Variable"
    fontSize: "clamp(36px, 4.05vw, 56px)"
    fontWeight: 600
    lineHeight: 1.27
    letterSpacing: "-0.04em"
  body:
    fontFamily: "Host Grotesk, Pretendard Variable"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.7
rounded:
  sm: "2px"
  md: "2px"
  lg: "4px"
  pill: "999px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.background}"
    rounded: "{rounded.md}"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.primary-deep}"
---

## Overview

랜딩은 Persuade, 안내는 Read, 포털은 Operate. 연구를 시작하는 사람에게는 간결한 출발점을, 업무 중인 사람에게는 명확한 상태와 다음 행동을 제공한다. 제품 사실과 중립 원칙은 PRODUCT.md를 따른다. 스타일은 일반 CSS이며 Tailwind를 추가하지 않는다.

## 로그인 뒤 화면: 방향 A "조용한 작업대" (2026-11-30)

의뢰자(/app)·기관(/cro)·운영자(/admin)·토큰 회신(/q)은 아래 규칙이 위 Colors·Typography·Shapes보다 우선한다. 랜딩(.a)은 그대로다(랜딩은 시안 보고 따로 정함).
값은 `components/shell/tokens-openai.css`, 부품 모양은 `components/shell/look-a.css`. 시안: https://claude.ai/artifact/7aRj8TBgkWTKPfdZPppjgt

- 색: 따뜻한 중립 회색(바탕 #ecece8, 패널 #fdfdfb) + 잉크 #1b1b19 하나. 상태색은 실패(빨강)·완료(초록)에만. 주의는 색 없이 테두리. 노랑은 쓰지 않는다.
- 글꼴: Pretendard 하나. 숫자·요청 번호도 같은 글꼴 + tabular-nums.
- 모서리: 카드·패널 14, 입력 10, 작은 표시 6. 버튼·칩·세그먼트·상태 배지·아이콘 버튼은 알약.
- 표: 세로선 없음, 가로선 하나, 머리는 바탕 없이 회색 글자, 줄 높이 50 안팎.
- 차이·강조: 바탕색이 아니라 값 앞 점 + 굵게.
- 상세 열기: 넓은 화면은 오른쪽 드로어(바깥 흐림), 휴대폰은 아래에서 올라오는 시트(끌어 내려 닫기).

## Colors

모든 색의 실제 정의는 `app/globals.css`. 종이색 바탕(--surface)에 흑연 단색(--brand, --ink)을 쓰고, 형광펜 노랑(--acc-fill, --brand-tint)은 "차이"를 보여 줄 때만 쓴다. 예전 녹색(#246457 계열)은 2026-11-03에 메일 버튼까지 모두 걷어냈다. 메일처럼 CSS 변수를 못 쓰는 곳은 같은 값을 인라인으로 적는다(버튼 #1b1b19 바탕, #f4f4f0 글자, 모서리 2px). 공개·인증·포털·토큰 회신은 같은 토큰을 공유한다. 다크 모드는 `data-theme`의 CSS 변수로만 바꾼다. 성공·경고·오류 색은 의미가 있는 상태에 한해 사용한다. 꼬리말도 같은 테마를 유지한다.

## Typography

라틴은 Host Grotesk, 한글은 셀프호스트 Pretendard Variable, 숫자·코드는 IBM Plex Mono(--font-sans, --font-mono). 한글은 keep-all, 긴 사용자 입력은 overflow-wrap으로 보호한다. 큰 제목은 56px 이내, -0.04em보다 좁게 하지 않는다. 포털 제목은 29px, 행 제목은 16px, 보조 정보는 12~14px. 요청 번호·금액·기간은 tabular-nums를 사용한다.

## Layout

공개 사이트는 최대 78rem, 기본 좌우 24px, 휴대전화 22px. 첫 화면은 설명과 사진의 두 열이며 899px 이하에서 한 열이 된다. 시험 분야는 필터와 펼침 목록, 안내는 선으로 구분한 순서, 비교 설명은 항목표로 구성한다. 기존 상세 설명은 `/how-it-works`로 보존한다.

포털은 960px 이상에서 244px 사이드바와 72px 상단 바. 그 아래에서는 상단 바와 하단 탭을 쓴다. 요청 목록은 넓은 화면에서 정렬된 열, 좁은 화면에서는 두 열로 정보를 재배치한다. 가로로 긴 업무 표는 표 컨테이너 안에서만 스크롤한다.

## Elevation & Depth

테두리 또는 표면색으로 그룹을 구분한다. 광고성 부유 카드나 그림자 중첩을 쓰지 않는다. 실험실 이미지는 생성한 브랜드 분위기 자료이며 특정 기관의 사진이나 시험 수행 증거가 아니다. `public/images/lab-glassware.prompt.txt`에 출처를 기록한다. 브랜드 필름 C안의 배경(AI 생성, 화면에 "AI 생성 이미지"로 표시)은 `docs/brand-film/PROMPTS.txt`에 기록하며, 비용·계정 정보는 남기지 않는다.

## Shapes

모서리는 거의 각지게: 입력·버튼·알림 2px(--r-sm, --r-md), 큰 표면 4px(--r-lg). pill은 필터와 짧은 태그에 한한다. 네 구멍의 단추 마크를 공개와 포털에서 공통으로 사용한다. 아이콘은 Phosphor regular; 기존 양식의 SVG 아이콘은 기능을 보존한다.

## Components

- 기본 행동은 채운 버튼, 보조 행동은 테두리 버튼, 문서 이동은 텍스트 링크.
- 시험 분야 필터는 aria-pressed, 상세 항목은 aria-expanded. 검색 결과 개수는 status로 안내.
- 모바일 메뉴는 native dialog로 포커스를 가두고 Escape와 닫기 버튼을 제공한다.
- 시험 제안은 기존 규칙을 그대로 사용한다. 네이티브 select가 상태 변경 때 재마운트되지 않도록 컴포넌트를 바깥에 정의한다.
- 포털 목록은 검색·상태 필터·비어 있음·일치 결과 없음 상태를 제공한다.
- 키보드 focus-visible을 유지하고 축소 모션 설정을 존중한다. 반복 업무는 불필요한 진입 애니메이션을 쓰지 않는다.
- 콘텐츠 필름 예외: 브랜드 필름(`components/site/BrandFilm.tsx`)은 UI가 아니라 콘텐츠이므로 장면 전환 600~900ms와 필름 길이의 keyframes 타임라인을 쓴다. 키프레임은 `lib/brand-film.ts`의 시각(초)에서 `components/site/brand-film-motion.ts`가 만든다. 움직이는 속성은 transform·opacity·clip-path뿐이고, 구간 커브는 ease-out·in-out(sine 포함)·linear만 쓴다(ease-in 없음). will-change는 쓰지 않으며, 동작 줄이기에서는 엔드카드 정지 화면만 보인다. 재생 제어 버튼 같은 UI는 그대로 300ms 이하.
- `/design-preview`는 `DANCHU_DESIGN_PREVIEW=1`에서만 보이는 합성 데이터 검토 화면. 기존 인증이나 데이터 접근 규칙을 바꾸지 않는다.

## Do's and Don'ts

제품에 있는 기능만 약속한다. 의뢰자·기관을 함께 고려한다. 기관의 순위나 기준을 임의로 정하지 않는다. 상세 견적 정보는 필요할 때 찾게 하고, 첫 화면에는 핵심 행동을 둔다. 가짜 기관·실적·인증·가격을 만들지 않는다. 카드 3개를 반복하는 장식적 구조, 그라데이션 글자, 자동 스크롤 효과, 명암 반전 섹션을 피한다. `main`은 운영 브랜치이며 이 디자인은 별도 브랜치에서 검토한다.
