# EGS-free-games-rss

A Cloudflare Worker (TypeScript + Hono) that polls the Epic Games Store `freeGamesPromotions` endpoint and serves an RSS feed of games that have gone free.

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Karsten-Zhou/EGS-free-games-rss)

## Architecture

```
Cron (every 5 min)
   │
   ▼
scheduled() ──runCheck()──► adaptive? ──no──► skip (zero API calls)
   │                           │ yes
   │                           ▼
   │                    fetch freeGamesPromotions
   │                           │
   │              compare current free offers with KV state
   │                           │
   │              new offers? ──► append to KV feed items (dedup by key)
   │                           │
   │              store upcoming start/end timestamps in KV
   │
GET /rss.xml ◄── build RSS (latest 50 items) from KV ── no Epic API call
```

### Adaptive polling

The cron fires every 5 minutes, but the handler only hits the Epic API when one of these holds:

1. First run ever (no KV state).
2. More than 4h since the last actual fetch (safety net for surprises not announced in the API's `upcomingPromotionalOffers`).
3. A known upcoming free-game start/end is within 35 minutes.

Because Epic freebies almost always start exactly when the previous ones end — and the API exposes those future timestamps — the worker typically makes only a handful of API calls per day, while still catching the weekly rotation (and mid-week/daily drops) within ~5 minutes.

## Endpoints

| Route      | Purpose                                        |
| ---------- | ---------------------------------------------- |
| `/rss.xml` | The RSS 2.0 feed (cached 5 min).               |
| `/refresh` | Force a check right now (handy for debugging). |
| `/`        | Human-readable pointer.                        |

## Setup

```bash
npm install
npm run deploy
```

Then subscribe to `https://<your-worker>.workers.dev/rss.xml` in any RSS reader.

## Local dev

```bash
npm run dev          # needs the preview KV id in wrangler.toml
# trigger the cron manually in the Wrangler dev session, or visit:
curl http://localhost:8787/refresh
curl http://localhost:8787/rss.xml
```
