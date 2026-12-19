import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "egs-free-games-rss",
    compatibilityDate: "2026-09-07",
    entrypoint,
    triggers: [
      triggers.scheduled({
        schedule: "*/5 * * * *",
      }),
    ],
    env: {
      FEED_LOCALE: bindings.text("en-US"),
      FEED_COUNTRY: bindings.text("US"),
      KV: bindings.kv({}),
    },
  },
});
