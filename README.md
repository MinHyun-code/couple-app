# 💑 우리의 날 - 커플 앱

> 마지막 정리: 2026-11-01 · 실제 코드/파일 구조를 기준으로 작성됨

## 1. 프로젝트 개요

- **무엇**: 연인 두 사람이 초대 코드로 계정을 연결해 일정·버킷리스트·대화·추억(사진/영상)을 함께 기록하는 모바일 앱 (앱 이름 `우리의 날`, 번들 ID `com.together.ourdays`)
- **목적**: 공유 캘린더를 중심으로 데이트 기록, 가고 싶은 곳(버킷리스트 + 인스타 릴스), 다녀온 지역 지도, 실시간 채팅, 홈 화면 D-day 위젯을 한 앱에서 제공
- **대상 사용자**: 한국어를 쓰는 커플 (UI 문구·지역 데이터 모두 한국 기준)
- **플랫폼**: iOS / Android (Expo, 주 테스트 기기는 아이폰 — 확인 필요)

---

## 2. 구현 기능 목록

상태: ✅ 완료 / 🚧 진행 중 / ⏳ 예정 / ❌ 취소 · 🔍 = 코드에서 확인한 내용이며 대화 기록에는 없음(아래 5번 참고)

### 인증 / 계정
| 기능 | 상태 | 위치 |
|---|---|---|
| 이메일 회원가입·로그인 (Supabase Auth) | ✅ 기존 계정용으로만 남김 ("기존 이메일 계정으로 로그인" 펼치기). 두 사람 모두 소셜 연결 후 제거 예정 | `src/screens/LoginScreen.tsx`, `authApi` |
| 세션 유지 (AsyncStorage) / 로그인 상태에 따라 자동 이동 | ✅ | `app/_layout.tsx`, `app/index.tsx` |
| 프로필 편집 (이름, 아바타 사진 업로드·400px 압축) / 로그아웃 | ✅ | `app/profile-edit.tsx`, `userApi.uploadAvatar` |
| 계정 삭제 (App Store 심사 5.1.1(v)) | ✅ 코드 완료 / ⏳ Edge Function 배포 필요 (4-6) — 내 정보 > 계정 삭제(두 번 확인). 내가 속한 커플 공간 전체(일정·사진·버킷리스트·채팅·캐릭터)와 Storage 사진, 프로필 사진, 계정을 지움. 상대방 계정은 남고 커플 연결 화면으로 감 | `app/profile-edit.tsx`, `authApi.deleteAccount`, `supabase/functions/delete-account` |
| 개인정보처리방침 | ✅ 앱 안 화면(로그인 화면 하단·프로필 탭) + App Store Connect용 웹 페이지 `docs/privacy-policy.html` (`npm run privacy:html`로 `src/lib/privacyPolicy.ts`에서 생성) | `app/privacy.tsx`, `src/lib/privacyPolicy.ts` |
| Apple 로그인 (iOS) | ✅ 코드 완료 / ⏳ Supabase·Apple 설정 필요 (4-6) — App Store 심사 4.8 대응. 웹 창 대신 기기 Apple 로그인 시트(`expo-apple-authentication`) → ID 토큰을 `signInWithIdToken`으로 전달. 로그인 화면 맨 위 공식 버튼, 로그인 연결 관리에서도 연결 가능 | `src/lib/socialAuth.ts`, `LoginScreen.tsx` |
| 소셜 로그인 (카카오·네이버·구글) | ✅ 코드 완료 / ⏳ 각 개발자 콘솔·Supabase 설정 필요 (4-6) — 시스템 로그인 창(`expo-web-browser`)으로 Supabase OAuth, Expo Go에서도 동작. 네이버는 커스텀 제공자 `custom:naver` + Edge Function `naver-userinfo` | `src/lib/socialAuth.ts`, `LoginScreen.tsx`, `supabase/functions/naver-userinfo` |
| 통합 로그인 (로그인 연결 관리) | ✅ 이메일이 같으면 Supabase가 자동으로 같은 계정으로 합침. 다르면 프로필 > 로그인 연결 관리에서 [연결] (`linkIdentity`) → 연결된 어느 방법으로든 같은 계정. 방법이 2개 이상이면 해제 가능. 화면에는 "연결됨/연결 안 됨"만 보이고 연결된 이메일 주소·이메일 로그인 줄은 표시하지 않음 | `app/login-methods.tsx` |

### 커플 연동
| 기능 | 상태 | 위치 |
|---|---|---|
| 초대 코드 발급 / 코드 입력으로 연동 / 코드 복사 | ✅ | `src/screens/CoupleConnectScreen.tsx`, `coupleApi` |
| 커플 설정: 사귄 날짜(기념일) 설정 | ✅ | `app/couple-settings.tsx` |
| 커플 설정: 하단 탭(버킷리스트/대화/지도) 표시 여부 — 상대방 화면에도 실시간 반영 | ✅ | `couples.menu_settings`, `useCoupleStore.updateMenuSettings` |
| 서로 부르는 별칭 (내 별칭은 상대방만 설정 가능) | ✅ | `app/nickname-settings.tsx`, `008_nicknames.sql` |
| 커플 연동 끊기 (`status='separated'`) | ✅ | `app/couple-settings.tsx` |
| 테마 색상 6종 (핑크/그린/블루/퍼플/코랄/민트, 기기별 저장) | ✅ | `src/theme.ts`, `useThemeStore` |

### 캘린더 (메인 탭)
| 기능 | 상태 | 위치 |
|---|---|---|
| 월별 공유 캘린더, 년/월 선택 모달, 날짜별 일정 패널(드래그로 닫기) | ✅ | `src/screens/CalendarScreen.tsx` |
| 일정 등록/수정/삭제, 카테고리 5종 (`date`/`anniversary`/`travel`/`daily`/`special`) | ✅ | `app/event/[id].tsx` |
| 기념일: 이모지 아이콘 지정 + **매년 반복** (다른 연도 일정을 현재 연도로 가상 매핑) | ✅ | `calendarApi.getByMonth`, `009_calendar_recurring_icon_idea.sql` |
| 일정에 사진 여러 장 업로드 (원본 + 200px 썸네일), 캐러셀·확대 보기(아래로 드래그해 닫기) | ✅ | `mediaApi.uploadImage`, `app/event/[id].tsx` |
| 일정 사진 순서 변경: 등록/수정 화면 4열 그리드에서 길게 눌러 끌기, 첫 사진은 "대표"(캘린더 날짜 칸 썸네일). 저장 버튼 누를 때 반영 | ✅ (DB에 `010` 실행 필요) | `src/components/SortablePhotoGrid.tsx`, `mediaApi.updateOrder`, `010_event_media_sort_order.sql` |
| 캘린더 날짜 칸에 첫 번째 사진 썸네일 / 기념일 아이콘 표시 | ✅ | `CalendarScreen.tsx` |
| 일정 점(최대 3개)을 카테고리별 색으로 표시 (데이트=테마색, 기념일=진한 테마색, 여행=민트, 일상=주황, 특별=보라) | ✅ | `CalendarScreen.tsx` (`categoriesByDate`) |
| 사귄 날 기준 100일 단위(100일·200일…)와 N주년을 날짜 칸에 자동 표시 (연한 원 배경 + 진한 라벨). 일정 등록 없이 `couple.anniversary`로 계산, 주년이 100일 단위보다 우선 | ✅ | `CalendarScreen.tsx` (`milestonesByDate`) |
| 일정 ↔ 버킷리스트 연결 (`date_idea_id`) | ✅ | `app/event/[id].tsx`, `009_calendar_recurring_icon_idea.sql` |
| 일정에 지역(시/군/구) 지정 (`region_code`) — 지역 즐겨찾기(기기별) | ✅ | `004_map_region.sql`, `useFavoriteRegionsStore` |
| 일정 등록/수정 화면: 글쓰기 앱 스타일 (헤더 `<` + 저장, 날짜 줄, 테두리 없는 제목 + 구분선 + 메모 입력, 키보드와 동시에 올라오는 툴바(`useAnimatedKeyboard`) — 버킷리스트/지역/키보드 내리기), 일정 삭제 버튼은 상세(조회) 화면에만. 사진은 4열 그리드(첫 칸 📷+개수, 각 사진 ✕로 삭제, 길게 눌러 끌어서 순서 변경). 상세 화면도 같은 스타일: 헤더 `<`, 날짜 줄 오른쪽 `···`(수정/삭제 — 버튼 바로 아래 뜨는 드롭다운 `MoreMenuPopover`, 삭제는 가운데 확인 카드), 날짜 줄(아이콘·날짜·카테고리·매년 반복·작성자 — 나·상대 모두 별칭 → 이름 → 이메일 앞부분 순으로 "○○ 작성", 프로필 화면과 같은 규칙), 제목 아래 메모(라벨 없음, 없으면 숨김), 버킷리스트·지역 태그, 사진은 둥근 카드 캐러셀(여러 장이면 다음 사진이 살짝 보임, 카드마다 "1/3" 표시) | ✅ | `app/event/[id].tsx` |

### 버킷리스트 (데이트 목록)
| 기능 | 상태 | 위치 |
|---|---|---|
| 위시리스트 → 예정 → 완료 탭, 등록/수정/삭제, 카테고리 6종 | ✅ | `src/screens/DateIdeasScreen.tsx` |
| 항목별 인스타그램 릴스/게시물 링크 여러 개 + 하트(좋아요) + 메모 | ✅ | `instagram_links` (JSONB) |
| 릴스 뷰어: 세로 스와이프, 모바일 UA로 원본 게시물 WebView 표시 | ✅ | `src/screens/ReelViewerScreen.tsx` |
| 연결된 일정 목록 표시 | ✅ | `calendarApi.getByDateIdea` |

### 대화 (채팅)
| 기능 | 상태 | 위치 |
|---|---|---|
| 실시간 채팅 (Supabase Realtime), 읽음 표시, 메시지 삭제 | ✅ | `app/(tabs)/chat.tsx`, `messageApi`, `002_messages.sql` |
| 위로 스크롤 시 과거 메시지 페이지 로딩 | ✅ | `messageApi.getOlderThan` |
| 채팅 배경 이미지 설정 (기기별 로컬 저장) | ✅ | `chat.tsx` (`chat_bg_<userId>`) |

### 지도
| 기능 | 상태 | 위치 |
|---|---|---|
| 한국 시/군/구 SVG 지도, 일정이 있는 지역 색칠, 확대·축소(최대 8배), 지역 탭 시 해당 일정 목록 시트 | ✅ | `src/screens/MapScreen.tsx`, `src/data/koreaRegions.json`, `src/data/regions.ts` |

### 푸시 알림
| 기능 | 상태 | 위치 |
|---|---|---|
| Expo 푸시 토큰 발급 후 `users.push_token`에 저장 | ✅ | `src/lib/notifications.ts`, `007_push_token.sql` |
| 상대방에게 알림 전송: 새 일정 / 새 버킷리스트 / 새 릴스 / 새 메시지 | ✅ (클라이언트에서 Expo Push API 직접 호출) | `sendPushNotification` |
| 알림 탭 시 해당 화면으로 이동 (콜드 스타트 포함) | ✅ | `resolveNotificationRoute`, `app/_layout.tsx` |
| 기념일 알림: 100일 단위(100일·200일…)·N주년 당일 오전 9시. 서버 없이 각 기기에서 로컬 예약(두 사람 모두 수신), 가까운 12개만 예약(iOS 64개 한도). 앱 시작·사귄 날 변경(실시간 반영)·로그아웃 시 재예약/취소, identifier `milestone-날짜`로 중복 방지 | ✅ | `scheduleMilestoneNotifications`, `app/_layout.tsx` |

### 홈 화면 위젯 (함께한 날 D-day)
| 기능 | 상태 | 위치 |
|---|---|---|
| Android 위젯 (`react-native-android-widget`, headless task) | ✅ 코드 완료 / 실기기 동작 확인 필요 | `widgets/DdayWidget.tsx`, `widget-task-handler.tsx`, `index.js` |
| iOS **잠금화면** 위젯 (WidgetKit `accessoryRectangular` / `accessoryInline`, App Group `group.com.together.ourdays.widget`) — "함께한 지 / N일째 ෆ" 표시 | ✅ 코드 완료 / 실기기 동작 확인 필요 (Expo Go에서는 안 보임, TestFlight 빌드로 확인) | `targets/widget/DdayWidget.swift`, `src/lib/widgetSync.tsx` |

### 기존 README에 있었으나 현재 상태가 다른 기능
| 기능 | 상태 | 비고 |
|---|---|---|
| 캐릭터 꾸미기 (아이템 장착, 레벨업) | 🚧 화면·API는 있으나 **탭에서 숨김** (`href: null`), 진입 경로 없음. 아이템 이미지 에셋 없음 | `src/screens/CharacterScreen.tsx`, `characterApi`. 숨긴 이유·향후 계획 확인 필요 |
| 유튜브/인스타 영상 공유 & 재생 (일정별) | 🚧 화면은 있으나 **진입 경로 없음** (`/media/...`로 이동하는 코드 없음). 인스타 영상은 현재 버킷리스트 릴스 기능으로 대체된 것으로 보임 | `src/screens/MediaPlayerScreen.tsx`, `app/media/[eventId].tsx`. 확인 필요 |

---

## 3. 기술 스택 & 구조

### 스택
- **언어**: TypeScript (`typescript ~6.0.3`), Swift (iOS 위젯)
- **프레임워크**: Expo SDK 58 (`expo ^58.0.0`), React Native `0.88.1`, React `19.3.0`, Expo Router `~58.0.29` (typed routes 사용) — 2026-11-01 SDK 57 → 58 업그레이드
- **백엔드**: Supabase (`@supabase/supabase-js` — Auth, Postgres + RLS, Realtime, Storage)
- **상태관리**: `zustand` (+ `persist` 미들웨어로 AsyncStorage 저장)
- **주요 라이브러리**: `date-fns`(ko 로케일), `expo-image`, `expo-image-picker`, `expo-image-manipulator`, `expo-notifications`, `expo-clipboard`, `react-native-reanimated` 4.7 + `react-native-worklets` 0.13, `react-native-gesture-handler` 3 (기존 `Gesture.*` + `GestureDetector` 방식 그대로 사용 — v3에서도 지원), `react-native-svg`, `react-native-zoom-toolkit`(지도 확대), `react-native-webview`(릴스), `react-native-youtube-iframe`, `react-native-android-widget`, `@bacons/apple-targets`(iOS 위젯 타깃)
- **폰트**: Pretendard(`FONT`, 본문), 여기어때 잘난체 `Jalnan2`(`FONT_HEADING`, 제목) — `assets/fonts/`
- **빌드**: EAS Build (`eas.json`: `development`(dev client) / `preview` / `production`), EAS Update (`runtimeVersion.policy = appVersion`)

### 폴더 구조
```
couple-app/
├── app.json                    # Expo 설정 (공개해도 되는 값만)
├── app.config.js               # app.json + .env/EAS 환경 변수의 Supabase 설정을 합침
├── .env.example                # 필요한 환경 변수 이름 목록 (.env는 git 제외)
├── .easignore                  # EAS 업로드 제외 목록 (.gitignore와 같되 Jalnan2 폰트는 업로드)
├── index.js                    # 앱 진입점: expo-router/entry + Android 위젯 task 등록
├── widget-task-handler.tsx     # Android 위젯 headless task (AsyncStorage에서 기념일 읽어 렌더)
├── widgets/DdayWidget.tsx      # Android 위젯 UI
├── targets/widget/             # iOS 위젯 (DdayWidget.swift, expo-target.config.js)
├── app/                        # Expo Router 라우트
│   ├── _layout.tsx             # 루트 Stack, 세션 감지, 폰트 로드, 푸시 토큰 동기화, 알림 탭 라우팅
│   ├── index.tsx               # 스플래시 → /login | /couple-connect | /(tabs) 리다이렉트
│   ├── login.tsx               # → LoginScreen
│   ├── couple-connect.tsx      # → CoupleConnectScreen
│   ├── couple-settings.tsx     # 커플 설정 (메뉴 표시, 별칭 진입, 기념일, 연동 끊기)
│   ├── nickname-settings.tsx   # 별칭 설정
│   ├── profile-edit.tsx        # 내 정보 편집 / 로그아웃 / 계정 삭제
│   ├── login-methods.tsx       # 로그인 연결 관리 (Apple·카카오·네이버·구글 연결/해제)
│   ├── privacy.tsx             # 개인정보처리방침 (로그인 전에도 열림)
│   ├── event/[id].tsx          # 일정 상세·등록(id=new)·수정, 사진, 반복, 아이콘, 지역, 버킷리스트 연결
│   ├── media/[eventId].tsx     # → MediaPlayerScreen (현재 진입 경로 없음)
│   └── (tabs)/
│       ├── _layout.tsx         # 하단 탭 (menu_settings에 따라 탭 숨김)
│       ├── index.tsx           # 캘린더 → CalendarScreen
│       ├── dates.tsx           # 버킷리스트 → DateIdeasScreen
│       ├── chat.tsx            # 대화 (화면 코드가 라우트 파일에 직접 있음)
│       ├── map.tsx             # 지도 → MapScreen
│       ├── character.tsx       # 캐릭터 (탭 숨김)
│       └── profile.tsx         # 프로필 (커플 카드, 초대 코드, 테마, 내 정보/커플 설정 진입)
├── src/
│   ├── components/             # SortablePhotoGrid (일정 사진 길게 눌러 순서 바꾸기)
│   ├── lib/
│   │   ├── supabase.ts         # Supabase 클라이언트 (expoConfig.extra에서 URL/키 읽음 — 값은 app.config.js가 env에서 주입)
│   │   ├── api.ts              # authApi, userApi, coupleApi, calendarApi, dateApi, characterApi, mediaApi, messageApi
│   │   ├── socialAuth.ts       # 소셜 로그인·계정 연결 (OAuth 창 열기 → 콜백 URL에서 세션 저장, Apple은 네이티브 ID 토큰)
│   │   ├── privacyPolicy.ts    # 개인정보처리방침 본문 (앱 화면·docs/privacy-policy.html 공용)
│   │   ├── notifications.ts    # 푸시 권한/토큰, 전송, 알림→라우트 변환
│   │   └── widgetSync.tsx      # 커플 데이터 변경 시 위젯 데이터 동기화 (Android/iOS)
│   ├── store/index.ts          # useAuthStore, useCoupleStore(Realtime 구독), useThemeStore, useFavoriteRegionsStore
│   ├── screens/                # 화면 컴포넌트 (Calendar, DateIdeas, ReelViewer, Map, Login, CoupleConnect, Character, MediaPlayer)
│   ├── data/                   # 한국 시/군/구 SVG path 데이터 + 헬퍼
│   ├── types/index.ts          # DB 대응 타입
│   ├── theme.ts                # 폰트 상수, 테마 색상
│   └── assets/                 # app-icon.png(1024 정사각형 앱 아이콘), app-adaptive-icon.png, splash.png (icon.png·adaptive-icon.png는 예전 세로형, 미사용)
├── docs/privacy-policy.html    # App Store Connect에 넣을 개인정보처리방침 웹 페이지 (생성 파일)
├── scripts/build-privacy-html.mjs  # privacyPolicy.ts → docs/privacy-policy.html
├── assets/fonts/               # Pretendard, D2Coding(미사용), Jalnan2(로컬에만 있음 — git 제외)
└── supabase/
    ├── migrations/             # SQL Editor에 순서대로 수동 실행하는 스키마 파일
    └── functions/
        ├── naver-userinfo/     # 네이버 프로필 → 표준 OIDC userinfo 변환 (Deno Edge Function, tsconfig에서 제외)
        └── delete-account/     # 계정 삭제 (호출한 본인의 커플 공간·Storage 사진·계정 삭제, service role 사용)
```

### DB 테이블 (Supabase)
`users`, `couples`, `calendar_events`, `date_ideas`, `characters`, `character_items`, `event_media`, `messages` — 모두 RLS 적용, 같은 커플만 조회 가능.
Storage 버킷: `avatars`(프로필 사진), `event-images`(일정 사진) — **public 버킷이어야 함**(앱이 공개 URL로 표시), 버킷 생성은 대시보드에서 수동. 접근 정책은 `011_security_hardening.sql`: 목록 조회·업로드는 본인 폴더(`avatars/<user id>`) / 내 커플 일정 폴더(`event-images/<event id>`)만.
초대 코드 연동은 RPC `join_couple(p_code)` (SECURITY DEFINER) — `couples`는 당사자만 조회·수정 가능 (011).

---

## 4. 실행 방법

### 4-1. Supabase 설정
1. [supabase.com](https://supabase.com)에서 프로젝트 생성
2. **SQL Editor**에서 `supabase/migrations/`의 파일을 번호 순서대로 실행
   - `001_initial_schema.sql` → `002_messages.sql` → `003_menu_settings.sql` → `004_map_region.sql` → `005_date_idea_instagram_link.sql` → `006_date_idea_instagram_link_like.sql` → `007_push_token.sql` → `008_nicknames.sql` → `009_calendar_recurring_icon_idea.sql` → `010_event_media_sort_order.sql`
   - `002b_messages_read_at.sql`은 **예전 버전의 002를 이미 실행한 DB에서만** 실행 (최신 002에는 이미 포함 — 둘 다 실행하면 정책 중복 에러)
   - `009`는 `ADD COLUMN IF NOT EXISTS`라서 컬럼을 이미 수동으로 추가한 운영 DB에서 실행해도 안전 (기존 컬럼 정의는 바뀌지 않음)
   - `010`은 사진 순서 저장용 UPDATE 정책 + 기존 사진 sort_order 채우기 (여러 번 실행해도 안전). **실행 안 하면 사진 순서 바꾸고 저장할 때 오류 안내가 뜸**
3. **Storage**에서 `avatars`, `event-images` 버킷을 public으로 생성
4. **Project Settings > API**에서 Project URL과 anon(publishable) key 확인

### 4-2. 환경 변수 / 설정 값 (값은 여기 적지 않음)
**환경 변수** (`.env` — git 제외. `.env.example`을 복사해서 값 채우기)

| 이름 | 용도 | 읽는 곳 |
|---|---|---|
| `SUPABASE_URL` | Supabase 프로젝트 URL | `app.config.js` → `expo.extra.supabaseUrl` |
| `SUPABASE_ANON_KEY` | Supabase anon/publishable key | `app.config.js` → `expo.extra.supabaseAnonKey` |
| `EXPO_ROUTER_DISABLE_RN_NAVIGATION_CHECK` | Expo Router의 React Navigation 버전 검사 비활성화 (`1`) | Expo CLI (`eas.json`의 각 build profile `env`에도 있음) |

**`app.json`에 그대로 두는 값** (앱 바이너리·스토어에 어차피 노출되는 식별자라 비밀이 아님)

| 이름 | 용도 |
|---|---|
| `expo.extra.eas.projectId`, `expo.updates.url` | EAS 프로젝트 ID / EAS Update 주소 (푸시 토큰 발급에도 사용) |
| `expo.ios.appleTeamId` | iOS 서명용 Apple Team ID |

**EAS 클라우드 빌드**: `.env`는 git에서 제외돼 빌드 서버에 올라가지 않으므로, 빌드 전에 EAS 환경 변수를 등록해야 함 (값은 직접 입력):
```bash
eas env:create --name SUPABASE_URL --environment production --visibility plaintext
eas env:create --name SUPABASE_ANON_KEY --environment production --visibility sensitive
# development / preview 프로필로도 빌드한다면 --environment 를 바꿔서 같은 방식으로 등록
```

### 4-3. 설치 & 실행
**필요: Node.js 22.13 이상** (Expo SDK 58 요구사항. 이 PC는 nvm-windows 사용 — `nvm install 22.23.4` → `nvm use 22.23.4`, 관리자 권한 터미널이 필요할 수 있음)
```bash
npm install
cp .env.example .env        # 그다음 .env에 SUPABASE_URL, SUPABASE_ANON_KEY 값 입력
# 여기어때 잘난체 폰트를 직접 받아서 assets/fonts/Jalnan2TTF.ttf 로 저장 (저장소에 없음, 아래 참고)
npx expo install --fix      # Expo SDK와 패키지 버전 맞추기
npx expo start --go         # 아이폰 Expo Go로 실행 (평소 방식)
```
- **제목 폰트 `Jalnan2`(여기어때 잘난체)는 저장소에 포함하지 않음** (재배포 라이선스 문제로 `.gitignore` 처리). 새로 clone했다면 여기어때 공식 배포처에서 잘난체2 TTF를 받아 정확히 `assets/fonts/Jalnan2TTF.ttf` 이름으로 넣어야 함. 파일이 없으면 `app/_layout.tsx`의 `require`가 실패해 번들링이 안 됨.
- **평소 실행 방식: Windows PC + 아이폰 Expo Go 앱.** 사용자는 아이폰만 있고 Mac이 없음. `npx expo start --go` 후 아이폰 카메라로 QR을 찍으면 Expo Go로 열림. `expo-dev-client`가 설치돼 있어 그냥 `npx expo start`하면 개발용 앱 모드로 뜨므로 `--go`를 붙이거나 터미널에서 `s`를 눌러 Expo Go 모드로 바꿀 것.
- **Expo Go는 최신 SDK 하나만 지원** (아이폰은 예전 버전 설치 불가). Expo Go가 새 SDK로 업데이트되면 "Either upgrade this project to SDK XX…" 오류가 나므로 프로젝트도 `npx expo install expo@^XX --fix`로 따라 올려야 함.
- Expo Go에서는 위젯이 동작하지 않음 (위젯 라이브러리는 네이티브 모듈이 없으면 아무 동작도 안 하는 대체 코드로 넘어가서 앱은 죽지 않음). 위젯 등 네이티브 기능은 **TestFlight**로 확인 (4-4).
- 개발용 앱(development build, `eas device:create` 기기 등록 필요)은 **쓰지 않음** — 사용자는 TestFlight로만 실제 앱을 테스트함.

### 4-4. TestFlight 빌드 / 배포 (실제 앱 테스트 방법)
**처음 한 번**: EAS 환경 변수 등록 (4-2), `npm install -g eas-cli@latest`, `eas login`
```bash
eas build --profile production --platform ios --auto-submit   # 빌드 후 App Store Connect(TestFlight)로 자동 업로드
# 또는 따로: eas build --profile production --platform ios  →  eas submit --platform ios --latest
```
- 기기 등록 필요 없음. 업로드 후 Apple 처리 10~30분 → 아이폰 **TestFlight 앱**에서 설치. 본인(내부 테스터)은 심사 없음.
- **`.easignore`**: EAS는 이 파일이 있으면 `.gitignore` 대신 사용. `.gitignore`와 같지만 `assets/fonts/Jalnan2TTF.ttf`만 빠져 있어서, git에는 없는 폰트가 빌드 서버로는 업로드됨 (`eas build:inspect --stage archive`로 확인함). **`.gitignore`를 바꾸면 `.easignore`도 같이 수정할 것.**
- 코드를 바꿀 때마다 새로 빌드·업로드해야 함 (빌드 번호는 `autoIncrement`로 자동 증가).
- 잠금화면 위젯 확인: 잠금화면 길게 누르기 → 사용자화 → 잠금화면 → 위젯에서 "함께한 날" 추가 (앱을 한 번 열어야 날짜가 채워짐).
- Apple 쪽 문제로 막힐 수 있음: 계정 잠금(iforgot.apple.com), 개발자 약관 업데이트 미동의(developer.apple.com/account, App Store Connect → 비즈니스에서 동의). EU 판매자(trader) 정보는 EU 배포 시 필요.
- iOS 배포에는 Apple Developer 계정($99/년) 필요. Android는 `npm run build:android` (현재 사용 안 함)
- 앱 버전은 EAS 원격 관리(`appVersionSource: remote`, production `autoIncrement`)
- `eas.json`의 `submit.production.ios.ascAppId`(App Store Connect 앱의 Apple ID)가 있어서 질문 없는 모드(`--non-interactive`)에서도 `--auto-submit`으로 TestFlight 업로드까지 됨

### 4-6. 소셜 로그인 설정 (Apple · 카카오 · 네이버 · 구글) / 계정 삭제 함수
키·시크릿은 전부 **Supabase 대시보드에만** 넣는다 (저장소가 public이므로 코드·README에 적지 말 것).

**공통 — Supabase**
1. Authentication > URL Configuration > **Redirect URLs**에 추가: `coupleapp://**`, `exp://**` (Expo Go)
2. Authentication > Sign In / Providers 설정에서 **Allow manual linking** 켜기 (로그인 연결 관리의 [연결] 버튼)
3. 아래 각 제공자 콘솔에 등록할 **Callback URL**: `https://<프로젝트 ref>.supabase.co/auth/v1/callback` (네이버는 커스텀 제공자 생성 화면에 표시되는 값을 복사)

**구글** — [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
1. OAuth 동의 화면 구성 (외부, 앱 이름·지원 이메일) → 테스트 중이면 테스트 사용자에 두 사람 Gmail 추가, 아니면 "앱 게시"
2. 사용자 인증 정보 > OAuth 클라이언트 ID > **웹 애플리케이션**, 승인된 리디렉션 URI = Supabase Callback URL
3. Supabase > Providers > **Google** 켜고 Client ID / Client Secret 입력

**카카오** — [Kakao Developers](https://developers.kakao.com)
1. 애플리케이션 추가 → 앱 키의 **REST API 키**가 Client ID
2. 카카오 로그인 > 활성화 ON, Redirect URI = Supabase Callback URL
3. 카카오 로그인 > 보안 > **Client Secret** 생성·활성화
4. 동의항목: 닉네임·프로필 사진, **카카오계정(이메일)** — 이메일은 비즈앱 전환(개인은 본인인증) 후 설정 가능. 이메일 없이는 가입이 막힘(`users.email`이 NOT NULL)
5. Supabase > Providers > **Kakao** 켜고 REST API 키 / Client Secret 입력

**네이버** — [NAVER Developers](https://developers.naver.com/apps)
1. Edge Function 배포: `npx supabase login` → `npx supabase functions deploy naver-userinfo --no-verify-jwt --project-ref <프로젝트 ref>`
2. 애플리케이션 등록 → 사용 API **네이버 로그인**, 제공 정보: 이메일(필수)·이름·별명·프로필 사진, 환경 **PC 웹** 서비스 URL 아무 값, Callback URL = 아래 3에서 복사한 값
3. Supabase > Providers > **New Provider (Manual configuration, OAuth2)**
   - Identifier `custom:naver`, Client ID / Secret = 네이버 애플리케이션 값
   - Authorization URL `https://nid.naver.com/oauth2.0/authorize`
   - Token URL `https://nid.naver.com/oauth2.0/token`
   - UserInfo URL `https://<프로젝트 ref>.supabase.co/functions/v1/naver-userinfo`
4. 개발 중 상태에서는 네이버 앱의 **멤버관리**에 등록된 아이디만 로그인 가능 (두 사람 아이디 추가) — 검수 요청 전까지

**Apple** (iOS 기기 로그인 시트 방식 — 시크릿 키 필요 없음)
1. [Apple Developer > Identifiers](https://developer.apple.com/account/resources/identifiers/list) > `com.together.ourdays` > **Sign in with Apple** 체크 후 저장 (EAS가 빌드 때 자동으로 켜주기도 함 — `app.json`의 `ios.usesAppleSignIn`)
2. Supabase > Providers > **Apple** 켜고 **Client IDs**에 `com.together.ourdays` 입력 (Expo Go로 테스트하려면 쉼표로 `host.exp.Exponent`도 추가). Secret Key는 비워도 됨 (웹 OAuth 방식에서만 필요)
3. Apple은 이름을 **처음 로그인할 때 한 번만** 보내준다 → 그때 `full_name` 메타데이터로 저장. 사용자가 "나의 이메일 가리기"를 고르면 `@privaterelay.appleid.com` 중계 주소가 이메일이 됨 (다른 소셜 계정과 자동으로 합쳐지지 않으니 로그인 연결 관리에서 연결)

**계정 삭제 함수**: `npx supabase functions deploy delete-account --project-ref <프로젝트 ref>` (`--no-verify-jwt` 붙이지 말 것 — 로그인한 사용자 JWT로 본인 확인). 배포 안 하면 앱의 계정 삭제 버튼이 실패함

**통합 로그인 동작**: 이메일이 같으면 Supabase가 자동으로 같은 계정으로 합친다 (단 검증된 이메일만 — 네이버는 `@naver.com` 주소만 검증됨으로 보냄). 이메일이 다르면 기존 방법으로 로그인한 뒤 프로필 > **로그인 연결 관리**에서 [연결]. 연결 안 하고 다른 방법으로 로그인하면 커플 데이터가 없는 새 계정이 생김.

### 4-7. App Store 출시 (심사 제출) 체크리스트
코드 쪽 심사 대응(Apple 로그인 4.8, 계정 삭제 5.1.1(v), 개인정보처리방침, 한국어 사진 권한 문구, 1024 정사각형 아이콘)은 반영됨. 제출 전에 할 일:
1. **설정·배포**: 4-6의 Apple 설정, `delete-account` 배포 → TestFlight 빌드로 Apple 로그인·계정 삭제 직접 확인 (테스트 계정으로!)
2. **개인정보처리방침 URL**: `docs/privacy-policy.html`을 공개 주소에 올림 (예: GitHub 저장소 Settings > Pages > `main` 브랜치 `/docs` → `https://<아이디>.github.io/couple-app/privacy-policy.html`). 관리자 웹은 주소 비공개라 쓰지 않음
3. **App Store Connect > 앱 정보**: 개인정보처리방침 URL, 카테고리(라이프스타일), 연령 등급 설문
4. **앱 개인정보 보호(개인정보 라벨)**: 수집 — 연락처 정보(이메일, 이름), 사용자 콘텐츠(사진, 기타 콘텐츠: 일정·채팅), 식별자(사용자 ID), 기타(푸시 토큰은 해당 없음 처리 가능). 모두 "앱 기능" 목적, "사용자와 연결됨", **추적 안 함**
5. **버전 정보**: 6.9인치 아이폰 스크린샷(1320x2868 등) 최소 1장~10장, 설명, 키워드, 지원 URL(방침 페이지 주소나 GitHub 저장소 주소도 가능)
6. **심사 정보 > 로그인 정보**: 심사원은 소셜 로그인을 못 쓰는 경우가 많으니 **이메일 계정 2개를 만들어 커플로 연결해 두고** 그중 하나의 이메일·비밀번호를 입력. 메모에 "로그인 화면 하단 '기존 이메일 계정으로 로그인'을 눌러 입력" 이라고 적기 → 그래서 이메일 로그인은 출시 후에도 심사용으로 남겨둘 것
7. 빌드 선택 → 심사 제출. 거절되면 사유를 보고 고쳐서 재제출

### 4-5. 테스트 / 검사
- 테스트 코드·테스트 러너 없음
- 타입 검사: `npx tsc --noEmit` (현재 에러 있음 — 7번 참고)

---

## 5. 요청 히스토리 요약

> ⚠️ 이 README를 작성한 세션에는 이전 대화 기록이 남아 있지 않아(로컬에 남은 세션 기록은 이 README 정리 요청 하나뿐), 아래 내용은 **코드·마이그레이션·주석·기존 README에서 역추적한 것**입니다. 실제 요청 순서와 문구는 확인 필요입니다. git 이력은 2026-11-01 첫 커밋부터 시작하므로, 그 이전 변경 과정은 git으로도 확인할 수 없습니다.

| # | 요청 (추정) | 결과 |
|---|---|---|
| 1 | 커플 앱 기본 골격 (이메일 로그인, 초대 코드 연동, 공유 캘린더, 버킷리스트, 캐릭터, 영상 공유) | 기존 README + `001_initial_schema.sql` 작성 |
| 2 | 실시간 채팅 + 읽음 확인 | `002_messages.sql`, 이후 읽음 기능은 `002b`로 보강 |
| 3 | 버킷리스트/대화 탭 표시 여부를 커플이 함께 설정 | `003_menu_settings.sql`, 커플 설정 화면 |
| 4 | 일정에 지역 지정 + 지도 탭 | `004_map_region.sql`, `MapScreen`, 한국 시/군/구 데이터 |
| 5 | 지도 확대 시 탭이 씹히는 문제 수정 | 절대좌표 역산, 짧은 팬=탭 처리, longPress 보정 (`MapScreen.tsx` 주석) |
| 6 | 버킷리스트에 인스타 링크 → 여러 개 → 하트(좋아요) | `005` (단일 → 배열) → `006` (JSONB `{url, liked}`), 이후 `memo` 필드 추가(타입에만 존재) |
| 7 | 릴스를 앱 안에서 모바일처럼 보기 | `/embed/` 방식 → 모바일 UA로 원본 링크 열기로 변경 (`ReelViewerScreen.tsx` 주석) |
| 8 | 매년 반복 기념일, 기념일 아이콘, 일정↔버킷리스트 연결 | 코드 구현됨, 당시 마이그레이션 파일 없음 → #17에서 `009` 추가 |
| 9 | 일정 사진 업로드/썸네일/확대 보기 | `mediaApi.uploadImage`, `event-images` 버킷 |
| 10 | 푸시 알림 (일정/버킷리스트/릴스/채팅) + 알림 탭 시 이동 | `007_push_token.sql`, `notifications.ts` |
| 11 | 서로 부르는 별칭 | `008_nicknames.sql`, `nickname-settings.tsx` |
| 12 | 테마 색상, 프로필 사진, 채팅 배경, 지역 즐겨찾기 | `useThemeStore`, `uploadAvatar`, `chat_bg_*`, `useFavoriteRegionsStore` (기록되지 않은 구현) |
| 13 | 홈 화면 D-day 위젯 (iOS/Android) | `targets/widget`, `widgets/`, `widgetSync.tsx`, dev client 도입 |
| 14 | 캐릭터 탭 숨김 | `href: null` — 이유 확인 필요 |
| 15 | 이 README 재작성 (기존 README 내용 포함) | 본 문서 |
| 16 | 앞으로 기능 추가/제거/변경 시 README도 같이 수정 | 작업 규칙으로 등록 (7번 컨벤션 참고) |
| 17 | `.gitignore` 보강 + 누락 컬럼 마이그레이션 | `.gitignore`에 `node_modules/`, `dist/`, `.env`, `.env*.local`, `.claude/settings.local.json` 추가 / `009_calendar_recurring_icon_idea.sql` 작성 |
| 18 | 기본 브랜치 정하기 → 첫 커밋 → 원격 연결 | `master` → `main`으로 변경, 첫 커밋 완료. GitHub CLI 설치·로그인 |
| 19 | 저장소를 public으로, 중요한 값은 올리지 않기 | Supabase URL/anon key를 `app.json` → `.env` + `app.config.js`로 이동, `.env.example` 추가. 푸시 전이라 첫 커밋을 고쳐 써서 git 이력에도 남지 않게 함 → public 저장소 `MinHyun-code/couple-app` 생성·푸시, 원격 `app.json`에 키 없음 확인 |
| 20 | 여기어때 잘난체(Jalnan2) 폰트는 저장소에서 빼기 | git 이력 전체에서 폰트 파일 제거 후 강제 푸시(사용자가 직접 실행), `.gitignore`에 추가. 로컬 파일은 유지 |
| 21 | `expo start` 시 Expo Go "SDK 58로 업그레이드" 오류 | 처음엔 개발용 앱 실행을 안내했으나, 사용자가 항상 아이폰 Expo Go로만 실행해 왔음을 확인 → #22 |
| 22 | SDK 58로 업그레이드 | `npx expo install expo@^58 --fix` (잠금 파일 재생성), `StyleSheet.absoluteFillObject`(RN 0.88에서 삭제) 7곳 → `absoluteFill`, iOS 번들링 성공 확인. Node 22.13+ 필요 — 사용자가 nvm으로 직접 설치. 사용자가 아이폰 Expo Go에서 실행 확인 (2026-11-01) |
| 23 | 잠금화면 위젯 "함께한 지 N일째" 뒤에 하트 `ෆ` 추가 | `DdayWidget.swift`의 텍스트를 `"\(entry.days)일째 ෆ"`로 변경 (iOS만, Android 홈 화면 위젯은 그대로). 실기기 확인은 TestFlight 빌드로 |
| 24 | 개발용 앱으로 빌드해 보기 → TestFlight로 변경 | Apple 계정 잠금·약관 미동의로 막힘 → 해결(사용자). 기기 등록 단계에서 사용자가 TestFlight로만 테스트한다고 알려줌 → 개발용 앱 중단. `.easignore` 추가(폰트 업로드), EAS 환경 변수 등록은 권한 문제로 사용자가 직접 |
| 25 | 일정 메모 작성 시 키패드에 내용이 가려짐 → 글쓰기 화면처럼 디자인 변경 | 화면 스크롤 방식·메모 전용 입력창은 사용자가 별로라고 해서 되돌림. 사용자가 보낸 커뮤니티 글쓰기 화면 스크린샷 참고해서 편집 모드 재구성: 메모를 제목 바로 아래로 올리고 하단 툴바를 키보드 위에 고정. 이어서 편집 모드 사진도 썸네일 줄로 변경 (길게 눌러 삭제 → ✕ 버튼). 제목·메모 구분선 (메모 라벨은 넣었다가 사용자 요청으로 제거), 툴바 사진 버튼 제거, 툴바가 키보드보다 늦게 올라오던 문제 → KeyboardAvoidingView 대신 Reanimated `useAnimatedKeyboard`로 변경 (Reanimated 4에서 deprecated 표시지만 Expo Go에서 동작). 이후 상세 화면도 같은 스타일로 변경, ··· 드롭다운 메뉴, 사진 둥근 카드 캐러셀, 사진 순서 변경(길게 눌러 끌기 + `010` 마이그레이션). 아이폰 확인 필요 |
| 26 | 관리자 웹 완성·배포 | 별도 프로젝트 `../couple-admin` (Next.js 16). 린트·README 정리, GitHub 비공개 저장소 → Vercel Hobby 배포. 모바일 느림 → 인증 왕복 제거(`getClaims`), `next/image` 썸네일, 리전을 Supabase(ap-southeast-2)와 같은 `syd1`로 |
| 27 | 비밀번호 관리 안 하고 싶음 → 카카오·네이버·구글 로그인, 어떤 걸로 들어와도 통합 로그인 | 애플 로그인은 일단 보류. 로그인 화면에 소셜 버튼(이메일은 접어둠), 로그인 연결 관리 화면(`linkIdentity`), 네이버는 Supabase 커스텀 OAuth + Edge Function. 각 콘솔·Supabase 설정은 사용자 몫(4-6) |
| 28 | 관리자 웹 로그인도 소셜 로그인으로 | `../couple-admin` 비밀번호 로그인 제거 → 카카오·네이버·구글 + `/auth/callback`, `ADMIN_USER_IDS` 추가. Supabase Site URL이 `localhost:3000`이라 로그인 후 localhost로 가던 문제 → URL Configuration 수정(사용자) |
| 29 | 인스타 릴스를 Meta 공식 임베드로 | 공식 embed 코드(`blockquote` + `embed.js`)로 바꾸고 다시 보기 버튼까지 넣었으나 사용자가 별로라고 해서 **전부 되돌림** (원본 링크 + 모바일 UA 유지) |

---

## 6. 주요 결정 사항 & 이유

- **Supabase 단독 백엔드**: 별도 서버 없이 Auth·DB·Realtime·Storage를 사용. 권한은 전부 RLS로 처리.
- **마이그레이션은 SQL Editor 수동 실행**: Supabase CLI 미사용. 파일에 "이미 실행했어도 안전" 같은 재실행 고려가 들어가 있음(`IF NOT EXISTS` 등).
- **인스타 링크 저장 구조 변경**: `instagram_url`(TEXT) → `instagram_urls`(TEXT[]) → `instagram_links`(JSONB `[{url, liked, memo?}]`). 링크별 하트 상태를 저장하기 위함. 수정 시 기존 링크의 하트 상태는 유지.
- **릴스는 embed 대신 원본 링크 + 모바일 UA WebView**: embed 위젯이 PC 카드처럼 보여서, 실제 모바일 인스타 화면이 나오도록 변경. 2026-11-30에 Meta 공식 embed 코드(`blockquote` + `embed.js`)를 다시 시도했으나, 영상이 끝나면 반복 대신 "Instagram에서 다시 보기"만 뜨는 등 사용자가 별로라고 해서 되돌림.
- **매년 반복 일정은 DB에 복제하지 않고 조회 시 가상 생성**: `is_recurring` 일정 전체를 가져와 클라이언트에서 해당 월로 매핑 (`date` 타입에 LIKE가 불안정하기 때문). 2/29 같은 무효 날짜는 제외.
- **메뉴 설정은 커플 공용(DB), 테마·지역 즐겨찾기·채팅 배경은 기기별(AsyncStorage)**.
- **별칭은 상대방이 붙여줌**: `nickname_for_user1`은 user2가 설정. 본인은 자기 별칭을 바꿀 수 없음.
- **푸시는 클라이언트에서 Expo Push API 직접 호출**: 서버/Edge Function 없이 구현. 실패해도 앱 동작에 영향 없도록 무시.
- **위젯은 날짜 원본만 저장하고 D-day 계산은 위젯 쪽에서**: OS 주기 갱신(Android 1시간)만으로 날짜가 바뀌어도 숫자가 맞게 됨.
- **Expo Go → development build 전환**: 위젯 네이티브 타깃 때문에 `expo-dev-client` 추가.
- **캐릭터 탭 숨김**: 이유 확인 필요.
- **누락 컬럼은 `IF NOT EXISTS` 마이그레이션으로 보충**: 운영 DB에는 이미 컬럼이 수동으로 추가돼 있을 가능성이 높아서, 새 DB와 기존 DB 모두에서 안전하게 실행되도록 함. 새 DB 기준 정의는 `is_recurring BOOLEAN NOT NULL DEFAULT FALSE`, `icon TEXT`, `date_idea_id UUID → date_ideas(id) ON DELETE SET NULL`(버킷리스트 삭제 시 일정은 남김).
- **SDK 58 업그레이드 (개발용 앱 대신 Expo Go 유지)**: 사용자는 Windows + 아이폰 환경이라 Mac 없이 쓸 수 있는 Expo Go가 기본 실행 수단. 아이폰 Expo Go가 SDK 58만 지원하게 돼서, EAS 개발용 앱 빌드보다 SDK를 따라 올리는 쪽을 택함. 위젯 등 네이티브 기능은 TestFlight 빌드로 테스트 (사용자는 개발용 앱을 쓰지 않음).
- **기본 브랜치는 `main`**: GitHub 기본값과 맞추기 위함. 커밋이 없을 때 `master`에서 이름만 바꿈.
- **GitHub 저장소는 public, Supabase 설정 값은 env로 분리**: 사용자가 public을 원함. Supabase URL/anon key만 `.env`(로컬)·EAS 환경 변수(빌드)로 옮김. EAS projectId·Apple Team ID는 빌드된 앱에 어차피 들어가는 공개 식별자이고, env로 옮기면 EAS CLI가 프로젝트를 못 찾는 등 빌드 설정이 복잡해져서 `app.json`에 남김.
- **`.claude/settings.local.json`은 git에서 제외, `.claude/settings.json`은 커밋 대상**: 개인 권한 설정과 프로젝트 공용 설정을 분리.

---

## 7. 앞으로 참고할 내용

### 지켜야 할 규칙 / 컨벤션 (코드에서 관찰된 것)
- 사용자 지적 사항 기록은 이전 대화가 없어 확인 불가 → **확인 필요**. 아래는 현재 코드 스타일 기준.
- 세미콜론 없음, 작은따옴표, 2칸 들여쓰기
- 라우트 파일(`app/`)은 가능하면 `src/screens/`의 화면을 re-export만 함 (예외: `chat.tsx`, `profile.tsx`, 설정 화면들, `event/[id].tsx`)
- Supabase 호출은 `src/lib/api.ts`의 `xxxApi` 객체에만 모으고, 에러는 `throw` → 화면에서 `Alert.alert('오류', e.message)`
- 주석·UI 문구는 한국어, 해요체 문구 (`~했어요`, `~할까요?`)
- 색상은 `THEMES[themeKey]`, 폰트는 `FONT` / `FONT_HEADING` 상수 사용
- DB 변경 시 `supabase/migrations/NNN_설명.sql` 새 파일 추가 + 상단에 "Supabase SQL Editor에 붙여넣고 실행하세요" 주석, `src/types/index.ts` 타입도 같이 수정
- 키·토큰 등 민감 정보는 README·커밋 메시지에 쓰지 않기
- **기능을 추가·제거·변경하면 같은 작업에서 이 README도 수정** (기능 목록 상태, 구조, 실행 방법, 요청 히스토리, 결정 사항, 알려진 문제/다음 할 일/확인 필요) — 사용자 요청 사항

### 알려진 문제 / 제약 / 주의점
1. **운영 DB 컬럼 정의 불일치 가능성**: `009`는 이미 있는 컬럼을 건드리지 않으므로, 운영 DB에 수동으로 추가된 `is_recurring` / `icon` / `date_idea_id`의 타입·기본값·FK가 `009`와 다를 수 있음 (확인 필요). `009`를 운영 DB에 실행했는지도 확인 필요.
2. **Storage 버킷 설정이 코드/SQL에 없음**: `avatars`, `event-images` 버킷과 정책은 대시보드에서 수동 설정.
3. **줄바꿈(LF/CRLF)**: 이 PC는 `core.autocrlf=true`라서 `git add` 때 "LF will be replaced by CRLF" 경고가 나옴. 동작에는 문제 없음. 다른 OS에서도 작업한다면 `.gitattributes`로 통일하는 것을 고려.
4. **anon key는 저장소에서 빠졌어도 앱 안에는 들어 있음**: 배포된 앱을 분석하면 Supabase URL/anon key를 꺼낼 수 있음 (Supabase 구조상 정상). 실제 데이터 보호는 **RLS 정책**에 달려 있으므로 6번 RLS 허점을 먼저 막아야 함. `service_role` 키는 절대 앱·저장소에 넣지 말 것.
5. **타입 에러** (실행에는 영향 없음, SDK 58 기준): `npx tsc --noEmit` 실패 — 탭 아이콘 `color` 타입(`app/(tabs)/_layout.tsx`), 리스트 헤더/푸터에 `Element | null` 전달(`chat.tsx`, `event/[id].tsx`), `useRef<ScrollView>` / `useRef<View>` ref 타입 변경으로 `scrollTo`·`measureInWindow` 타입 에러(`event/[id].tsx`, `MapScreen.tsx`), `react-native`에서 `ViewToken` 타입 export 사라짐(`MediaPlayerScreen.tsx`, `ReelViewerScreen.tsx`), `TextInput`의 `includeFontPadding` prop(`chat.tsx`), `MediaPlayerScreen.tsx`의 암시적 `any`.
6. **RLS 허점 (보안)**:
   - `couples_select`/`couples_update`가 `status = 'pending'`인 모든 커플을 누구나 조회·수정 가능
   - 별칭 "본인은 수정 불가" 규칙은 클라이언트에서만 지켜짐 (DB 정책상 커플 멤버는 두 컬럼 모두 수정 가능)
   - `media_insert`가 `added_by`만 확인하고 해당 일정이 내 커플 것인지 확인하지 않음
   - `messages_update_read`가 `read_at` 외 컬럼 수정도 막지 않음
   - 클라이언트가 상대 `push_token`으로 직접 푸시를 보내는 구조
7. **연동 끊기 후 재연결**: `separated` 상태가 되면 새 커플을 만들어야 함. 이전 기록 복구/재연결 흐름 없음.
8. **미사용 의존성/파일**: `expo-auth-session`, `expo-web-browser`(플러그인만 등록), `@expo-google-fonts/gaegu`, `expo-updates`(설정만), `assets/fonts/D2Coding-Regular.ttf`, `react-native-calendars`(import 없음). `dist/`(웹 export 결과물로 추정, 현재 git 제외).
9. **잘못 생성된 폴더**: 루트의 `{supabase/migrations,src}` 디렉터리 (중괄호 확장이 안 된 mkdir 흔적, 비어 있음) — 삭제해도 됨.
10. **진입 불가 화면**: `CharacterScreen`(탭 숨김), `MediaPlayerScreen`(라우트는 있으나 이동 코드 없음). 캐릭터 아이템 이미지(`items/*.png`)도 없음.
11. **`002b_messages_read_at.sql`**: 최신 `002`와 함께 실행하면 `messages_update_read` 정책이 중복되어 에러.
12. **원격 저장소**: GitHub `MinHyun-code/couple-app` (public) — https://github.com/MinHyun-code/couple-app , 기본 브랜치 `main`, 2026-11-01 첫 푸시. 소스·DB 스키마가 공개돼 있으므로 RLS 허점(6번)이 더 쉽게 드러남. GitHub CLI는 `C:\Program Files\GitHub CLI\gh.exe`에 설치됨 (기존에 열려 있던 터미널에서는 PATH에 없을 수 있음).
13. **Jalnan2 폰트는 저장소에 없음**: 공개 저장소·git 이력에서 제거함 (Pretendard·D2Coding은 SIL OFL이라 그대로 둠). clone한 환경에서는 이 파일이 없으므로 직접 받아 넣어야 함. EAS 빌드에는 `.easignore`로 업로드됨 (단, 이 PC처럼 로컬에 파일이 있을 때만). 이력 정리 때문에 2026-11-01에 `main`을 한 번 강제 푸시함. 예전 커밋(`9a7043e`)은 SHA로 직접 조회하면 GitHub 캐시에 아직 남아 있음(폰트만 포함, 키 없음) — 완전히 지우려면 저장소 삭제 후 재생성.
14. **Expo Go SDK 따라가기**: 아이폰 Expo Go가 SDK 59로 올라가면 다시 같은 오류가 남 → 그때마다 SDK 업그레이드 필요.
15. **앱 아이콘은 임시본**: 예전 아이콘(`icon.png`)이 852x1846 스플래시 이미지라, 그 안의 일러스트를 잘라 1024x1024 `app-icon.png`로 만듦. 원본이 작아 약간 흐릿함 → 고해상도 원본(1024 이상, 투명 배경 없음)으로 교체 권장.
17. **Apple 계정 삭제 시 토큰 철회 안 함**: Apple은 Apple 로그인 계정 삭제 시 Apple REST API로 토큰 철회(revoke)를 권장. 지금은 Supabase 계정만 삭제 (철회하려면 Apple 개인 키(.p8)로 client secret을 만들어 `delete-account`에서 호출해야 함). 심사에서 지적되면 추가.
16. **`npm audit` 취약점 경고**: 설치 시 29건(critical 1) 보고됨. 대부분 개발 도구 의존성으로 추정, `npm audit fix --force`는 Expo 버전을 깨뜨릴 수 있어 실행하지 않음 (확인 필요).

### 다음에 할 일 (우선순위 순)
0. App Store 출시: 4-7 체크리스트 진행. 소셜 로그인 설정(4-6) → 두 사람 모두 로그인 연결 관리에서 소셜 계정 연결. 이메일·비밀번호 로그인은 **심사용 데모 계정 때문에 남겨둠** (가입 탭만 숨기는 건 가능). 관리자 웹(`../couple-admin`)은 비밀번호 로그인이라 이메일 로그인 제거 전에 이메일 링크 로그인 등으로 바꿔야 함
1. EAS production 환경에 `SUPABASE_URL`, `SUPABASE_ANON_KEY` 등록 (4-2 참고) → TestFlight 빌드로 잠금화면 위젯(하트 포함) 확인 — 환경 변수 없이 빌드하면 앱이 켜지자마자 종료됨
2. ~~RLS 보강~~ → `011_security_hardening.sql`로 처리 (초대 코드 RPC, couples 당사자만, Storage 목록 조회 차단, event_media insert 커플 확인). **운영 DB에서 실행 필요 — 실행 후엔 빌드 25 이하에서 초대 코드 연동 불가**
3. 운영 DB에서 `009` 실행 여부와 기존 컬럼 정의 확인 (Supabase Table Editor에서 `calendar_events` 컬럼 확인)
4. Storage 버킷 생성도 SQL로 문서화 (정책은 011에 있음)
5. `npx tsc --noEmit` 에러 정리 (7번 알려진 문제 5 참고 — 전부 타입 선언 문제)
6. iOS/Android 위젯 실기기 동작 확인
7. 캐릭터·일정별 영상 공유 기능: 살릴지 제거할지 결정 후 정리, 미사용 패키지 제거
8. (선택) 푸시 전송을 Supabase Edge Function/DB 트리거로 이전, 설정 값을 `app.config.js` + env로 이전

### 확인 필요 항목
- 이전 세션에서의 실제 요청 내용·순서·사용자 지적 사항(코딩 규칙 등) — 기록 없음
- 운영 DB의 `is_recurring` / `icon` / `date_idea_id` 컬럼 정의가 `009`와 같은지, `009`를 실행했는지
- `avatars` / `event-images` 버킷이 public인지 (011 실행 전에는 공개 키로 파일 목록까지 조회됐음 — 2026-12-27 확인)
- 캐릭터 탭을 숨긴 이유와 향후 계획 (❌ 취소인지 ⏳ 보류인지)
- 일정별 유튜브/인스타 영상 공유(`MediaPlayerScreen`)를 버킷리스트 릴스로 대체한 것인지
- 소셜 로그인 각 콘솔·Supabase 설정 완료 여부 (4-6), 네이버 커스텀 제공자가 Edge Function userinfo로 실제 로그인되는지 실기기 확인
- iOS/Android 위젯이 실제 기기에서 동작 확인됐는지
- 주 테스트 기기(아이폰/안드로이드)와 App Store / Play Store 배포 진행 상황
- `dist/` 폴더 용도 (웹 배포 여부)