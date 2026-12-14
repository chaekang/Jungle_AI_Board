# NestJS 단일 백엔드

인증·후기·댓글·태그·관리자·RAG·좌석 추천·좌석 메타데이터를 모두 NestJS가 처리한다. Python 서버와 서버 간 HTTP 호출은 제거했다. React는 `VITE_API_BASE_URL` 하나만 사용한다.

```text
브라우저 → Nginx / React → NestJS → PostgreSQL + pgvector
                              └→ OpenAI API (RAG 답변 생성)
                              └→ MCP (KOPIS 공연 검색, Exa 외부 후기 검색)
```

## 코드 위치

| 역할 | 코드 |
| --- | --- |
| Agent 입력 검증·라우팅 | `apps/nest-api/src/agent/agent.controller.ts`, `dto/seat-recommendation.dto.ts` |
| 질문 해석·좌석 후보 추출 | `apps/nest-api/src/agent/agent-query-parser.ts` |
| 후기 조회·점수화·비교·RAG 조합 | `apps/nest-api/src/agent/seat-agent.service.ts` |
| 근거·주의사항·답변 문장 | `apps/nest-api/src/agent/agent-response.builder.ts` |
| 좌석 레이아웃·방향·캐시 | `apps/nest-api/src/mcp/seat-metadata.service.ts` |
| 공연 메타데이터 선택 | `apps/nest-api/src/mcp/external-musical-metadata.service.ts` |
| 임베딩·RAG | `apps/nest-api/src/rag` |

Agent는 `MetadataService`, `SeatReviewsService`, `RagService`를 직접 호출한다. 후기 조회에는 기존 권한·숨김·삭제 규칙을 적용한다. 좌석 배치와 기본 공연 메타데이터는 서버에 등록된 정보를 조회하는 REST API로 제공한다.

AI 패널의 공연 찾기는 표준 MCP 클라이언트로 내부 `search_performances` 도구를 호출해 KOPIS 공연 목록을 검색한다. 내부에 동일 좌석 후기가 없을 때는 Exa MCP에서 외부 후기를 찾는다. 좌석이 일치하는 관람 기록을 원문 링크와 함께 보여주고, 비교 순위는 내부 후기 평점으로 산정한다. `KOPIS_API_KEY`와 `EXA_API_KEY`는 각각 해당 기능을 활성화한다.

## API와 호환성

| 기능 | NestJS 경로 |
| --- | --- |
| 추천·비교 | `POST /agent/seat-recommendations` |
| 공연 일정 검색 | `POST /agent/performance-search` |
| 좌석 레이아웃 | `GET /mcp/seat-layouts/:theaterName` |
| 공연 정보 | `GET /mcp/musical-productions/:musicalTitle` |
| 캐시 초기화 | `POST /mcp/cache/refresh` |
| 데모 | `GET /hello`, `POST /chat` 및 `/demo/hello`, `/demo/chat` |

Docker에서는 `/api`를 앞에 붙여 호출한다. 기존 공개 경로 `/agent`, `/mcp`, `/demo`도 Nginx가 NestJS로 전달한다. 로컬 개발에서는 기본 주소 `http://localhost:3000`을 사용한다.

성공 응답의 필드와 HTTP 200은 유지한다. 잘못된 입력은 NestJS의 공통 형식 `{ statusCode, message, error }`와 HTTP 400으로 반환한다. 프론트의 공통 API 함수가 이 오류 형식을 처리한다. 질문은 2~500자, 후보는 없거나 2~3개의 서로 다른 좌석, 근거 개수는 1~10개로 검증한다.

후보는 좌석 번호와 공연·시즌을 각각 유지해 검색한다. 후보 중 직접 후기가 없는 좌석이 있으면 비교를 보류한다. 비교 조회 오류는 후기 없음으로 숨기지 않는다. 일반 질문은 기존처럼 조회 실패 시 RAG와 안전 응답을 시도한다.

RAG가 실패하거나 기본 8초를 넘기면 후기 기반 답변으로 전환한다. `AGENT_RAG_TIMEOUT_MS`로 시간을 조정할 수 있으며, 기한을 넘긴 OpenAI 요청은 취소 신호를 전달한다. Agent에도 기존 RAG 요청 제한 설정을 적용한다. 좌석 메타데이터 캐시는 10분 동안 보관하고 최대 256개 항목으로 제한한다.

## 실행·검증

```powershell
npm run nest:start
npm run web:dev
npm test
npm --prefix apps/nest-api run test:e2e -- --runInBand agent.e2e-spec.ts
npm run build
docker compose -f docker-compose.yml config --quiet
```

추천 회귀 테스트는 통합 이전 결과와 실제 검색 조건을 함께 비교한다. HTTP 통합 테스트는 실제 NestJS 모듈·라우팅·검증·요청 제한을 사용하며 DB와 RAG 공급자는 테스트 대역으로 대체한다. 실제 DB를 사용하는 전체 E2E와 컨테이너 실행은 별도로 검증해야 한다.

## 배포 후 확인

기존 Docker 실행을 갱신할 때 `docker compose up -d --build --remove-orphans`로 이전 보조 서버 컨테이너를 정리한다. PostgreSQL 볼륨은 유지한다. Lightsail 배포 스크립트는 이미 이 옵션을 사용한다.

배포 담당자는 배포 직후 `/api/health`, `/api/agent/seat-recommendations`, `/api/mcp/seat-layouts/...`를 확인하고 30분 동안 5xx·429 응답과 Agent 응답 시간을 관찰한다. 직접 후기 없는 후보는 비교 보류 응답을 반환해야 한다. 오류나 지연이 지속되면 이전 버전으로 되돌리고 백엔드·Nginx 로그를 확인한다.

`docs/review`의 일부 긴 학습 문서는 통합 이전 구조를 기록한다. 각 문서의 안내와 이 문서의 현재 경로를 기준으로 구분한다.
