import { fileURLToPath } from "node:url";
import { getViteConfig } from "astro/config";

// Tests start from the repository root, so Astro has to be told where the website is.
const root = fileURLToPath(new URL(".", import.meta.url));

export default getViteConfig(
  {
    root,
    test: {
      name: "web",
      include: ["test/**/*.test.ts"],
      setupFiles: ["../../vitest.setup.js"]
    }
  },
  { root }
);
