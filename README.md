# Astro Mailbox (Full-Stack Docker + PostgreSQL)

Astro(`@astrojs/node` standalone) + React 19 + PostgreSQL 16 + Docker Compose 기반의 **방문 히스토리 기록 · 문의 편지함 · 관리자 콘솔** 서비스입니다.

## 주요 기능

- **방문 히스토리 자동 기록 (`src/middleware.ts`)**: 정적 리소스/API/관리자 경로를 제외한 페이지 방문을 PostgreSQL `visits` 테이블에 비동기 기록 (IP는 `HMAC-SHA256` 해시로 익명화)
- **문의 편지함 (`/`)**: 새 문의 작성 시 조회 코드(`MB-XXXXXX`)가 발급되며, 조회 코드로 관리자 답변 확인 및 추가 답글 작성 가능
- **관리자 콘솔 (`/admin`)**: DB 세션 쿠키(`HttpOnly`, `SameSite=Lax`)로 보호되며 방문 통계/로그와 문의 스레드·답변을 관리
- **웹 표준 실시간 관리자 알림**
  - **SSE (`GET /api/admin/events`)**: 관리자 탭이 열려 있을 때 토스트, 알림음, 미확인 카운트, 백그라운드 데스크톱 알림 즉시 표시
  - **Web Push (`public/sw.js` + `VAPID`)**: `web-push` 라이브러리로 서버에서 직접 OS 알림 발송 (VAPID 키는 미지정 시 최초 실행 때 자동 생성해 `app_settings` 테이블에 영구 보관)

## 로컬 실행 방법 (Docker Compose)

```bash
cp .env.example .env
# 필요하면 .env의 ADMIN_PASSWORD, SESSION_SECRET 변경
docker compose up -d --build
```

- 사용자 문의 편지함: `http://localhost:4321/`
- 관리자 콘솔: `http://localhost:4321/admin` (기본 비밀번호: `admin1234!`)
- 헬스 체크: `http://localhost:4321/api/health`

종료:

```bash
docker compose down
```

## 보안 및 실운영 체크리스트

- 실제 서버 배포 시 `.env`의 `ADMIN_PASSWORD`, `SESSION_SECRET`, `POSTGRES_PASSWORD`를 반드시 강한 값으로 변경하세요.
- HTTPS 리버스 프록시(Caddy / Nginx / Cloudflare Tunnel 등) 뒤에서 운영할 때는 `COOKIE_SECURE=true`로 설정하세요.
- **Web Push**는 `localhost` 또는 **HTTPS** 환경에서만 동작합니다. iOS Safari에서는 "홈 화면에 추가(PWA)" 후 알림을 허용할 수 있습니다.
