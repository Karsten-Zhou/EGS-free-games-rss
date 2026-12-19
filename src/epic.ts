
import type {
  EpicElement,
  EpicPromotionOffer,
  EpicResponse,
  FreeGame,
} from "./types";

const API_BASE =
  "https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions";

export interface FetchResult {
  games: FreeGame[];
  upcomingGames: FreeGame[];
  /** Future event timestamps (upcoming free promos start/end). */
  upcomingEvents: number[];
}

function isFree(offer: EpicPromotionOffer): boolean {
  return (
    offer.discountSetting?.discountType === "PERCENTAGE" &&
    (offer.discountSetting.discountPercentage ?? 100) === 0
  );
}

function pickImage(el: EpicElement): string | null {
  const preferred = ["OfferImageWide", "featuredMedia", "Thumbnail"];
  for (const type of preferred) {
    const hit = el.keyImages?.find((k) => k.type === type && k.url);
    if (hit) return hit.url;
  }
  return el.keyImages?.[0]?.url ?? null;
}

function pickSlug(el: EpicElement): string | null {
  const mapping =
    el.offerMappings?.[0]?.pageSlug ??
    el.catalogNs?.mappings?.[0]?.pageSlug ??
    null;
  if (mapping) return mapping;
  if (el.productSlug) return el.productSlug.replace(/\/home$/, "");
  return null;
}

function formatPrice(el: EpicElement): string {
  const fmt = el.price?.totalPrice?.fmtPrice?.originalPrice;
  if (fmt) return fmt;
  const raw = el.price?.totalPrice?.originalPrice;
  const decimals = el.price?.totalPrice?.currencyInfo?.decimals ?? 2;
  if (typeof raw === "number" && raw > 0) {
    return (raw / 10 ** decimals).toFixed(decimals);
  }
  return "";
}

function toFreeGame(el: EpicElement, offer: EpicPromotionOffer): FreeGame {
  const slug = pickSlug(el);
  return {
    key: `${el.namespace}/${el.id}@${offer.startDate}`,
    offerId: el.id,
    namespace: el.namespace,
    title: el.title,
    description: el.description ?? "",
    offerType: el.offerType,
    originalPrice: formatPrice(el),
    storeUrl: slug
      ? `https://store.epicgames.com/en-US/p/${slug}`
      : "https://store.epicgames.com/en-US/free-games",
    imageUrl: pickImage(el),
    startDate: offer.startDate,
    endDate: offer.endDate,
  };
}

/** Fetch + normalize the catalog. Throws on hard failure. */
export async function fetchFreeGames(
  locale: string,
  country: string,
): Promise<FetchResult> {
  const url = `${API_BASE}?locale=${encodeURIComponent(
    locale,
  )}&country=${encodeURIComponent(country)}&allowCountries=${encodeURIComponent(
    country,
  )}`;

  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "EGS-free-games-rss/1.0" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`Epic API responded ${res.status}`);
  }
  const json = (await res.json()) as EpicResponse;
  const elements = json.data?.Catalog?.searchStore?.elements;
  if (!elements) {
    throw new Error("Epic API returned no catalog data");
  }

  const now = Date.now();
  const games: FreeGame[] = [];
  const upcomingGames: FreeGame[] = [];
  const upcomingEvents: number[] = [];

  for (const el of elements) {
    const promos = el.promotions;
    if (!promos) continue;

    for (const group of promos.promotionalOffers ?? []) {
      for (const offer of group.promotionalOffers ?? []) {
        if (!isFree(offer)) continue;
        const start = Date.parse(offer.startDate);
        const end = Date.parse(offer.endDate);
        if (!Number.isFinite(start) || !Number.isFinite(end)) continue;

        if (start <= now && now < end) {
          games.push(toFreeGame(el, offer));
        }
      }
    }

    for (const group of promos.upcomingPromotionalOffers ?? []) {
      for (const offer of group.promotionalOffers ?? []) {
        if (!isFree(offer)) continue;

        const start = Date.parse(offer.startDate);
        const end = Date.parse(offer.endDate);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= now) {
          continue;
        }

        upcomingEvents.push(start, end);
        if (start > now) {
          upcomingGames.push(toFreeGame(el, offer));
        }
      }
    }
  }

  games.sort((a, b) => Date.parse(b.startDate) - Date.parse(a.startDate));
  upcomingGames.sort(
    (a, b) => Date.parse(a.startDate) - Date.parse(b.startDate),
  );

  return { games, upcomingGames, upcomingEvents };
}
