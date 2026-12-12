import { defineConfig, loadEnv, searchForWorkspaceRoot } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

export default defineConfig({
  plugins: [react(), {
    name: "operator-public-assets",
    apply: "build",
    config(_, { mode }) {
      if (loadEnv(mode, process.cwd(), "VITE_").VITE_OPERATOR_SESSION === "1") return { build: { copyPublicDir: false } };
    },
    generateBundle() {
      if (this.environment.config.build.copyPublicDir === false) {
        this.emitFile({ type: "asset", fileName: "monitor.svg", source: readFileSync(new URL("./public/monitor.svg", import.meta.url)) });
      }
    },
  }],
  server: {
    proxy: process.env.DEMO_API_ORIGIN
      ? { "/v1/demo/": { target: process.env.DEMO_API_ORIGIN } }
      : undefined,
    fs: {
      allow: [
        searchForWorkspaceRoot(process.cwd()),
        fileURLToPath(new URL("../contracts/fixtures", import.meta.url)),
      ],
    },
  },
});
