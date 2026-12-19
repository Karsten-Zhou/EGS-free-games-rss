# EGS-free-games-rss

A Cloudflare Worker (TypeScript + Hono) that polls the Epic Games Store `freeGamesPromotions` endpoint and serves RSS, JSON, and plain-text views of free games.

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
GET /feed.txt  ◄── readable text snapshot from KV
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
| `/feed.txt` | Plain-text snapshot of current and upcoming offers, status, and recent history. Served with `text/plain` and `Cache-Control: no-store`. |
| `/refresh` | Force a check right now (handy for debugging). |
| `/` | Human-readable pointer to the feeds. |

The JSON and text endpoints report:
- Current free games and their claim windows.
- Confirmed upcoming free games and their claim windows.
- The last successful check and Epic API status.
- Recent feed history (latest 20 in the text view, latest 50 in JSON).

## Setup

```bash
npm install
npm run deploy
```

Then subscribe to `https://<your-worker>.workers.dev/rss.xml` in any RSS reader, or consume `/feed.json` or `/feed.txt` from an application.

## Local dev

```bash
npm run dev
# trigger the cron manually in the local dev session, or visit:
curl http://localhost:8787/refresh
curl http://localhost:8787/rss.xml
curl http://localhost:8787/feed.json
curl http://localhost:8787/feed.txt
```
