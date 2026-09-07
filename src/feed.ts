
import { escape } from "html-escaper";
import { Feed } from "feed";
import type { FeedItem } from "./types";

export const FEED_TITLE = "Epic Games Store — Free Games";
export const FEED_LINK = "https://store.epicgames.com/en-US/free-games";

const SERVICE_DOWN_TITLE = "Temporarily unable to check for free games";
const SERVICE_DOWN_DESCRIPTION =
  "Something went wrong while we were checking for newly free games. The listings may be out of date — please double-check the Epic Games Store directly. New posts will resume automatically once things are back to normal.";

function itemHtml(item: FeedItem): string {
  const parts: string[] = [];
  if (item.imageUrl) {
    parts.push(`<p><img src="${escape(item.imageUrl)}" alt="" /></p>`);
  }
  parts.push(`<p>${escape(item.description)}</p>`);
  const facts: string[] = [];
  if (item.originalPrice) facts.push(`Was: <s>${escape(item.originalPrice)}</s> → Free`);
  if (item.startDate) {
    facts.push(
      `Free from <b>${new Date(item.startDate).toUTCString()}</b> to <b>${new Date(item.endDate).toUTCString()}</b>`,
    );
  }
  facts.push(`<a href="${escape(item.storeUrl)}">Claim on the Epic Games Store</a>`);
  parts.push(`<ul>${facts.map((f) => `<li>${f}</li>`).join("")}</ul>`);
  return parts.join("");
}

export function buildFeed(
  items: FeedItem[],
  feedUrl: string,
  outageSince: number | null,
): string {
  const feed = new Feed({
    title: FEED_TITLE,
    description:
      "Newly free games on the Epic Games Store (published when they go free).",
    id: FEED_LINK,
    link: FEED_LINK,
    language: "en",
    image:
      "https://cms-assets.unrealengine.com/AVzjeqAbLRKi3W5jq0CAvz/cmb81xhxk3ttl07mzk4qbhiy1",
    favicon: "https://www.epicgames.com/favicon.ico",
    copyright:
      "Game data © Epic Games. Feed generated from the public freeGamesPromotions endpoint.",
    updated: new Date(outageSince ?? items[0]?.publishedAt ?? Date.now()),
    generator: "EGS-free-games-rss (Cloudflare Worker)",
    feedLinks: {
      rss: feedUrl,
    },
  });

  // A dedicated outage entry, listed before the games so readers see it first.
  if (outageSince !== null) {
    feed.addItem({
      title: SERVICE_DOWN_TITLE,
      id: "notice:service-down",
      link: FEED_LINK,
      description: SERVICE_DOWN_DESCRIPTION,
      content: `<p>${SERVICE_DOWN_DESCRIPTION}</p>`,
      date: new Date(outageSince),
    });
  }

  for (const item of items.slice(0, 50)) {
    feed.addItem({
      title: `Free now: ${item.title}${item.originalPrice ? ` (was ${item.originalPrice})` : ""}`,
      id: `epic-free:${item.key}`,
      link: item.storeUrl,
      description: item.description,
      content: itemHtml(item),
      date: new Date(item.publishedAt),
      image: item.imageUrl ? { url: item.imageUrl, title: item.title } : undefined,
      category: item.offerType ? [{ name: item.offerType }] : [],
    });
  }

  return feed.rss2();
}
