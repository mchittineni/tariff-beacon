import preact from "@astrojs/preact";
import { defineConfig } from "astro/config";
import serviceWorker from "./integrations/service-worker.js";

export default defineConfig({
  site: "https://mchittineni.github.io",
  base: "/tariff-beacon",
  integrations: [preact(), serviceWorker()]
});
