# React Web

This folder contains the React frontend built with Vite.

All requests, including seat recommendations and MCP seat layouts, use the
NestJS API. Set `VITE_API_BASE_URL` in `.env.local` for local development
(default: `http://localhost:3000`). Production builds use the same setting;
Docker Compose defaults to `/api` so Nginx forwards requests to NestJS.

The shared request helper sends auth cookies with `credentials: "include"`.
For a separate API domain, configure the NestJS CORS allowlist and cookie
settings to match the frontend origin. No separate Agent server URL is needed.

## Setup

```powershell
cd apps/web-react
npm install
```

## Run

```powershell
cd apps/web-react
npm run dev
```

## Build

```powershell
cd apps/web-react
npm run build
```
