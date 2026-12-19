/**
 * Minimal typings for the Epic Games Store
 * freeGamesPromotions endpoint response.
 */

export interface EpicKeyImage {
  type: string;
  url: string;
}

export interface EpicPromotionOffer {
  startDate: string;
  endDate: string;
  discountSetting: {
    discountType: string;
    discountPercentage?: number;
  };
}

export interface EpicElement {
  title: string;
  id: string;
  namespace: string;
  description: string;
  offerType: string;
  productSlug: string | null;
  urlSlug: string | null;
  keyImages: EpicKeyImage[];
  catalogNs?: { mappings?: { pageSlug: string; pageType: string }[] | null } | null;
  offerMappings?: { pageSlug: string; pageType: string }[] | null;
  price?: {
    totalPrice?: {
      originalPrice?: number;
      fmtPrice?: { originalPrice?: string };
      currencyInfo?: { decimals?: number };
    };
  };
  promotions?: {
    promotionalOffers?: { promotionalOffers: EpicPromotionOffer[] }[];
    upcomingPromotionalOffers?: { promotionalOffers: EpicPromotionOffer[] }[];
  } | null;
}

export interface EpicResponse {
  errors?: unknown[];
  data?: {
    Catalog?: {
      searchStore?: {
        elements: EpicElement[];
      };
    };
  };
}

/** A free game that is currently or soon to be claimable. */
export interface FreeGame {
  /** Stable unique key: namespace + offer id + promotion start. */
  key: string;
  offerId: string;
  namespace: string;
  title: string;
  description: string;
  offerType: string;
  /** Human-readable original price, e.g. "$19.99" (may be empty). */
  originalPrice: string;
  /** Best-effort canonical store URL. */
  storeUrl: string;
  /** Hero/wide image URL from the API payload (no external fetch). */
  imageUrl: string | null;
  /** When the free promotion starts (ISO). */
  startDate: string;
  /** When the free promotion ends (ISO). */
  endDate: string;
}

/** A feed entry persisted in KV. */
export interface FeedItem {
  key: string;
  title: string;
  description: string;
  offerType: string;
  originalPrice: string;
  storeUrl: string;
  imageUrl: string | null;
  startDate: string;
  endDate: string;
  /** When we first published the item (epoch ms). */
  publishedAt: number;
}

/** Adaptive scheduler state and latest successful offer snapshot. */
export interface SchedulerState {
  lastFetch: number;
  /** Epoch-ms timestamps of upcoming events (upcoming free promos start/end). */
  nextEvents: number[];
  /** Keys of offers that were free at last check. */
  lastFreeKeys: string[];
  /** Latest successfully fetched offers that are free now. */
  currentFreeGames?: FreeGame[];
  /** Confirmed future free offers returned by Epic's API. */
  upcomingFreeGames?: FreeGame[];
}
