import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { createRequire } from "node:module";

const pagesBase = process.env.PAGES_BASE;

const webRequire = createRequire(path.resolve(__dirname, "../web/package.json"));
const vuePlugin = webRequire("@vitejs/plugin-vue");
const vue = (vuePlugin.default || vuePlugin)();

export default defineConfig({
  base: pagesBase && pagesBase.length > 0 ? pagesBase : "/",
  server: {
    host: "127.0.0.1",
    port: 5174,
    proxy: {
      "/v1": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },
    },
  },
  plugins: [
    {
      name: "homepage-shared-avatar-mode",
      enforce: "pre",
      resolveId(source, importer) {
        if (!importer) return null;
        if (source !== "../adapters/mode.js" && source !== "../../adapters/mode.js" && source !== "./mode.js" && source !== "./adapters/mode.js") return null;
        const resolved = path.resolve(path.dirname(importer.split("?")[0]), source);
        if (resolved === path.resolve(__dirname, "../web/src/adapters/mode.js")) {
          return path.resolve(__dirname, "./src/adapters/sharedAvatarMode.js");
        }
        return null;
      },
    },
    {
      name: "live-avatar-embed-manifest",
      generateBundle(_options, bundle) {
        for (const output of Object.values(bundle)) {
          if (output.type === "chunk" && output.isEntry && output.name === "live-avatar-embed") {
            this.emitFile({
              type: "asset",
              fileName: "live-avatar-manifest.json",
              source: JSON.stringify({ file: output.fileName }),
            });
          }
        }
      },
    },
    react(),
    vue,
  ],
  define: {
    "import.meta.env.VITE_SHARED_PAGES": JSON.stringify(Boolean(pagesBase)),
    "import.meta.env.VITE_SHARED_HOMEPAGE": "true",
    __VUE_OPTIONS_API__: "true",
    __VUE_PROD_DEVTOOLS__: "false",
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      vue: path.resolve(__dirname, "../web/node_modules/vue/dist/vue.runtime.esm-bundler.js"),
    },
  },
  build: {
    rollupOptions: {
      preserveEntrySignatures: "exports-only",
      input: {
        main: path.resolve(__dirname, "index.html"),
        "live-avatar-embed": path.resolve(__dirname, "src/mountLiveAvatar.tsx"),
      },
    },
  },
});
