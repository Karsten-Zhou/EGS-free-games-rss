import { Hono } from "hono";
import { fetchFreeGames } from "./epic";
import { buildFeed } from "./feed";
import {
  clearOutage,
  getItems,
  getOutage,
  getState,
  putItems,
  putState,
  setOutage,
} from "./store";
import type { FeedItem, FreeGame } from "./types";

const app = new Hono<{ Bindings: Env }>();

/**
 * Adaptive polling:
 * - Always fetch if we never have, or if > 4h passed since last fetch (safety net).
 * - Otherwise fetch only when we're within EVENT_WINDOW of a known upcoming
 *   free-game start/end (the weekly Thursday rotation, daily drops, etc.).
 * - Epic free promotions almost always start exactly when the previous ones
 *   end, and the API tells us those timestamps ahead of time — so between
 *   events we skip the API call entirely.
 */
const SAFETY_INTERVAL_MS = 4 * 60 * 60 * 1000;
const EVENT_WINDOW_MS = 35 * 60 * 1000;

/**
 * Run one poll cycle. On a real (successful) fetch we clear any "service
 * down" notice; if fetching throws, we surface a single refreshed notice to
 * feed subscribers (so they know items may be stale) and rethrow so the
 * caller can log/report the error. The notice auto-clears on next success.
 */
async function runCheck(env: Env, now: number): Promise<string> {
  const state = await getState(env.KV);
  const nextEvent = state?.nextEvents.length ? Math.min(...state.nextEvents) : null;
  const shouldFetch =
    !state ||
    state.currentFreeGames === undefined ||
    state.upcomingFreeGames === undefined ||
    now - state.lastFetch > SAFETY_INTERVAL_MS ||
    (nextEvent !== null && now >= nextEvent - EVENT_WINDOW_MS);

  if (!shouldFetch) {
    return `skip: next event ${nextEvent ? new Date(nextEvent).toISOString() : "n/a"}`;
  }

  try {
    const { games, upcomingGames, upcomingEvents } = await fetchFreeGames(
      env.FEED_LOCALE ?? "en-US",
      env.FEED_COUNTRY ?? "US",
    );

    const prevKeys = new Set(state?.lastFreeKeys ?? []);
    const currentKeys = new Set(games.map((g) => g.key));
    const fresh = games.filter((g) => !prevKeys.has(g.key));

    if (fresh.length > 0) {
      const items = await getItems(env.KV);
      const nowIso = new Date(now).toISOString();
      const newItems: FeedItem[] = fresh.map((g: FreeGame) => ({
        key: g.key,
        title: g.title,
        description: g.description,
        offerType: g.offerType,
        originalPrice: g.originalPrice,
        storeUrl: g.storeUrl,
        imageUrl: g.imageUrl,
        startDate: g.startDate,
        endDate: g.endDate,
        publishedAt: now,
      }));
      await putItems(env.KV, [...newItems, ...items]);
      console.log(`published ${newItems.length} new item(s) at ${nowIso}`);
    }

    await putState(env.KV, {
      lastFetch: now,
      nextEvents: upcomingEvents,
      lastFreeKeys: [...currentKeys],
      currentFreeGames: games,
      upcomingFreeGames: upcomingGames,
    });

    // Reached the API fine — clear any outage notice.
    await clearOutage(env.KV);

    return `fetched: ${games.length} free now, ${upcomingGames.length} upcoming offers, ${fresh.length} new`;
  } catch (err) {
    // Epic unreachable — record the outage (refreshed, not stacked).
    await setOutage(env.KV, now);
    throw err;
  }
}

function formatTimestamp(value: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : value;
}

function formatGame(game: FreeGame): string {
  const lines = [
    `- ${game.title}`,
    `  Claim window: ${formatTimestamp(game.startDate)} to ${formatTimestamp(game.endDate)}`,
  ];

  if (game.originalPrice) lines.push(`  Original price: ${game.originalPrice}`);
  lines.push(`  Store: ${game.storeUrl}`);

  const description = game.description.replace(/\\s+/g, " ").trim();
  if (description) lines.push(`  Description: ${description}`);

  return lines.join("\\n");
}

app.get("/", (c) =>
  c.text(
    "Epic Free Games RSS\\n\\nRSS feed: /rss.xml\\nJSON feed: /feed.json\\nText feed: /feed.txt\\nForce refresh: /refresh\\n",
  ),
);

app.get("/rss.xml", async (c) => {
  const [items, outage] = await Promise.all([
    getItems(c.env.KV),
    getOutage(c.env.KV),
  ]);
  const feedUrl = new URL("/rss.xml", c.req.url).href;
  return c.body(buildFeed(items, feedUrl, outage), 200, {
    "Content-Type": "application/rss+xml; charset=utf-8",
    "Cache-Control": "public, max-age=300",
  });
});

/** Structured feed for clients that cannot consume RSS/XML. */
app.get("/feed.json", async (c) => {
  const [items, outage, state] = await Promise.all([
    getItems(c.env.KV),
    getOutage(c.env.KV),
    getState(c.env.KV),
  ]);

  const snapshotReady =
    state?.currentFreeGames !== undefined &&
    state?.upcomingFreeGames !== undefined;

  return c.json(
    {
      generatedAt: new Date().toISOString(),
      lastSuccessfulCheck: state
        ? new Date(state.lastFetch).toISOString()
        : null,
      status:
        outage !== null
          ? "epic-unavailable"
          : snapshotReady
            ? "ok"
            : "snapshot-pending",
      outageSince:
        outage === null ? null : new Date(outage).toISOString(),
      region: {
        locale: c.env.FEED_LOCALE ?? "en-US",
        country: c.env.FEED_COUNTRY ?? "US",
      },
      currentFreeGames: state?.currentFreeGames ?? [],
      upcomingFreeGames: state?.upcomingFreeGames ?? [],
      recentFeedItems: items.slice(0, 50).map((item) => ({
        ...item,
        publishedAt: new Date(item.publishedAt).toISOString(),
      })),
    },
    200,
    {
      "Cache-Control": "public, max-age=300",
    },
  );
});

/** Plain-text view of the same cached snapshot; no RSS/XML or JSON parsing needed. */
app.get("/feed.txt", async (c) => {
  const [items, outage, state] = await Promise.all([
    getItems(c.env.KV),
    getOutage(c.env.KV),
    getState(c.env.KV),
  ]);

  const snapshotReady =
    state?.currentFreeGames !== undefined &&
    state?.upcomingFreeGames !== undefined;
  const status =
    outage !== null
      ? "epic-unavailable"
      : snapshotReady
        ? "ok"
        : "snapshot-pending";

  const lines = [
    "Epic Games Store — Free Games",
    `Generated: ${new Date().toISOString()}`,
    `Status: ${status}`,
    `Region: ${c.env.FEED_LOCALE ?? "en-US"} (${c.env.FEED_COUNTRY ?? "US"})`,
    `Last successful check: ${state ? new Date(state.lastFetch).toISOString() : "unknown"}`,
  ];

  if (outage !== null) {
    lines.push(`Epic API outage since: ${new Date(outage).toISOString()}`);
  }

  lines.push(
    "",
    `CURRENTLY FREE (${state?.currentFreeGames?.length ?? 0})`,
    snapshotReady ? "" : "Snapshot has not been populated yet.",
  );

  const currentGames = state?.currentFreeGames ?? [];
  if (currentGames.length > 0) {
    lines.push(...currentGames.map(formatGame));
  } else if (snapshotReady) {
    lines.push("No currently free games in the latest successful check.");
  }

  const upcomingGames = state?.upcomingFreeGames ?? [];
  lines.push("", `CONFIRMED UPCOMING FREE GAMES (${upcomingGames.length})`, "");
  if (upcomingGames.length > 0) {
    lines.push(...upcomingGames.map(formatGame));
  } else {
    lines.push("No confirmed upcoming free games in the latest successful check.");
  }

  const recentItems = items.slice(0, 20);
  lines.push("", `RECENTLY PUBLISHED (${recentItems.length}, latest first)`, "");
  if (recentItems.length > 0) {
    for (const item of recentItems) {
      lines.push(
        `- ${item.title}`,
        `  Published: ${new Date(item.publishedAt).toISOString()}`,
        `  Store: ${item.storeUrl}`,
        "",
      );
    }
  } else {
    lines.push("No historical items yet.");
  }

  return c.text(lines.join("\\n") + "\\n", 200, {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
});

app.get("/refresh", async (c) => {
  const result = await runCheck(c.env, Date.now());
  return c.text(result + "\\n");
});

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const now = event.scheduledTime ?? Date.now();
    ctx.waitUntil(
      runCheck(env, now)
        .then((r) => console.log(`[cron] ${new Date(now).toISOString()} ${r}`))
        .catch((err) => console.error(`[cron] error: ${err}`)),
    );
  },
};
