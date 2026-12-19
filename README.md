# EGS-free-games-rss

A Cloudflare Worker (TypeScript + Hono) that polls the Epic Games Store `freeGamesPromotions` endpoint and serves an RSS feed plus a structured JSON snapshot of free games.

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
   │              store current + upcoming offers and event timestamps
   │
GET /rss.xml  ◄── build RSS history (latest 50 items) from KV ── no Epic API call
GET /feed.json ◄── current + upcoming offers and recent history from KV
```

### Adaptive polling

The cron fires every 5 minutes, but the handler only hits the Epic API when one of these holds:

1. First run ever, or a scheduler state created by an older version needs its offer snapshots populated.
2. More than 4h since the last actual fetch (safety net for surprises not announced in the API's `upcomingPromotionalOffers`).
3. A known upcoming free-game start/end is within 35 minutes.

Because Epic freebies almost always start exactly when the previous ones end — and the API exposes those future timestamps ahead of time — the worker typically makes only a handful of API calls per day, while still catching the weekly rotation (and mid-week/daily drops) within ~5 minutes.

## Endpoints

| Route | Purpose |
| --- | --- |
| `/rss.xml` | RSS 2.0 history of newly free games (cached 5 min). |
| `/feed.json` | Structured snapshot of currently free games, confirmed upcoming offers, service status, and recent history (cached 5 min). |
| `/refresh` | Force a check right now (handy for debugging). |
| `/` | Human-readable pointer to the feeds. |

The JSON endpoint reports:
- `currentFreeGames`: offers currently in their free-claim window.
- `upcomingFreeGames`: confirmed future free offers returned by Epic.
- `lastSuccessfulCheck` and `status`: freshness and upstream availability.
- `recentFeedItems`: the latest 50 historical feed entries.

## Setup

```bash
npm install
npm run deploy
```

Then subscribe to `https://<your-worker>.workers.dev/rss.xml` in any RSS reader, or consume `https://<your-worker>.workers.dev/feed.json` from an application.

## Local dev

```bash
npm run dev          # needs the preview KV id in wrangler.toml
# trigger the cron manually in the Wrangler dev session, or visit:
curl http://localhost:8787/refresh
curl http://localhost:8787/rss.xml
curl http://localhost:8787/feed.json
```
