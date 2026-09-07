import type { FeedItem, SchedulerState } from "./types";

const ITEMS_KEY = "feed:items";
const STATE_KEY = "state:scheduler";
const OUTAGE_KEY = "feed:outage";
const MAX_ITEMS = 200;

/** Everything here is KV-backed; free tier and plenty for this use case. */

/**
 * Epoch-ms timestamp of when the outage was last recorded, or null when the
 * Epic service is reachable. A single value = a single, refreshed notice;
 * deleting it on recovery auto-clears the notice from the feed.
 */
export async function getOutage(kv: KVNamespace): Promise<number | null> {
  const raw = await kv.get(OUTAGE_KEY, "json");
  return typeof raw === "number" ? raw : null;
}

export async function setOutage(kv: KVNamespace, since: number): Promise<void> {
  await kv.put(OUTAGE_KEY, JSON.stringify(since));
}

export async function clearOutage(kv: KVNamespace): Promise<void> {
  await kv.delete(OUTAGE_KEY);
}

export async function getItems(kv: KVNamespace): Promise<FeedItem[]> {
  const raw = await kv.get(ITEMS_KEY, "json");
  return Array.isArray(raw) ? (raw as FeedItem[]) : [];
}

export async function putItems(kv: KVNamespace, items: FeedItem[]): Promise<void> {
  await kv.put(ITEMS_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
}

export async function getState(kv: KVNamespace): Promise<SchedulerState | null> {
  return (await kv.get(STATE_KEY, "json")) as SchedulerState | null;
}

export async function putState(
  kv: KVNamespace,
  state: SchedulerState,
): Promise<void> {
  await kv.put(STATE_KEY, JSON.stringify(state));
}
