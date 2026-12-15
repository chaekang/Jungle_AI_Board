# Nest API

이 폴더에는 커튼콜 시트의 NestJS 백엔드가 있습니다.

인증·후기·댓글·태그·관리자·RAG뿐 아니라 좌석 추천 Agent와 MCP 메타데이터도
이 서버에서 처리합니다. Agent는 내부 HTTP 요청 대신 후기·극장·작품 서비스에
직접 접근합니다. 로컬 개발 기본 주소는 `http://localhost:3000`입니다.

## Agent와 MCP API

| 경로 | 기능 |
| --- | --- |
| `POST /agent/seat-recommendations` | 후기 근거를 바탕으로 좌석 추천·비교 |
| `POST /agent/performance-search` | 날짜, 지역, 작품명으로 KOPIS 뮤지컬 공연 검색 |
| `GET /mcp/seat-layouts/:theaterName` | 좌석 배치 정보와 캐시·실패 시 대체 응답 |
| `GET /mcp/musical-productions/:musicalTitle` | 외부 공연 메타데이터 |
| `POST /mcp/cache/refresh` | MCP 메타데이터 캐시 초기화 |

Docker Compose의 Nginx를 거치면 위 경로 앞에 `/api`를 붙입니다.
예를 들어 추천 요청은 `POST /api/agent/seat-recommendations`입니다.
프론트엔드는 `VITE_API_BASE_URL` 하나로 일반 API와 Agent·MCP API를 호출합니다.

## 공연 검색과 외부 좌석 후기

NestJS 환경에 `KOPIS_API_KEY`를 설정하면 AI 패널에서 공연을 검색할 수 있습니다.
Agent는 내부 MCP 서버의 `search_performances` 도구를 호출합니다.
`EXA_API_KEY`를 설정하면 내부에 동일 좌석 후기가 없을 때 Exa MCP의
`web_search_exa` 도구로 보완합니다. 두 키는 각각 독립적으로 설정합니다.

외부 후기의 발췌와 원문 링크는 추천 응답의 `externalEvidence`에 포함됩니다.
외부 후기의 평점은 비교 순위에 사용하지 않습니다. 운영에서 Exa를 활성화하기 전에
정확한 좌석 후기와 번호가 비슷한 다른 좌석 후기를 함께 검색해 채택 여부를 확인합니다.

## Run

```powershell
cd apps/nest-api
npm install
npm run start:dev
```

## Test

```powershell
cd apps/nest-api
npm test
npm run test:e2e
```

## Google OAuth

로컬에서 Google 로그인을 사용하려면 [Google Cloud의 클라이언트 화면](https://console.cloud.google.com/auth/clients)에서 유형이 **웹 애플리케이션**인 OAuth 클라이언트를 선택합니다. 승인된 리디렉션 URI에 `http://localhost:3000/auth/google/callback`을 등록한 뒤 `apps/nest-api/.env`에 아래 값을 설정합니다.

```env
GOOGLE_OAUTH_CLIENT_ID="your-google-client-id"
GOOGLE_OAUTH_CLIENT_SECRET="your-google-client-secret"
GOOGLE_OAUTH_REDIRECT_URI="http://localhost:3000/auth/google/callback"
GOOGLE_OAUTH_STATE_SECRET="a-long-random-state-secret"
WEB_APP_ORIGIN="http://localhost:5173"
```

설정을 바꾼 뒤 NestJS API를 다시 시작합니다. `GOOGLE_OAUTH_CLIENT_SECRET`은 서버에서만 사용합니다.

배포 환경에서 `/api`를 통해 서버에 접속하는 경우에는 공개 주소에 `/api/auth/google/callback`을 붙인 값을 Google Cloud의 승인된 리디렉션 URI와 서버의 `GOOGLE_OAUTH_REDIRECT_URI`에 똑같이 설정합니다. [Google 웹 서버 OAuth 안내](https://developers.google.com/identity/protocols/oauth2/web-server)
