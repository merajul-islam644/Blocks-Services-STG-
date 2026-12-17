import autoprefixer from "autoprefixer";
import fs from "node:fs";
import path from "node:path";
import tailwindcss from "tailwindcss";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const devHost = env.VITE_BLOCKS_DEV_HOST || "localhost";
  const devPort = Number(env.VITE_BLOCKS_DEV_PORT || 5173);
  const keyPath = path.resolve(".cert/dev-key.pem");
  const certPath = path.resolve(".cert/dev-cert.pem");
  const https =
    fs.existsSync(keyPath) && fs.existsSync(certPath)
      ? { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }
      : undefined;

  return {
    plugins: [react()],
    // PostCSS wired inline: on Vite 8.4 the standalone postcss.config.js was
    // not discovered, so Tailwind directives passed through raw and no
    // utilities were generated (the language/user dropdowns rendered unstyled).
    css: {
      postcss: {
        plugins: [tailwindcss(), autoprefixer()],
      },
    },
    server: {
      https,
      host: devHost,
      port: devPort,
      // The port is baked into the registered OIDC redirect URI — never let Vite drift.
      strictPort: true,
      allowedHosts: [devHost],
      // Functions surface: the OS fn gateway does not CORS-allow this origin.
      // Proxy same-origin in local dev; the deployment nginx mirrors these two
      // locations (see nginx.conf).
      proxy: {
        "/api/fn": { target: "https://stg-os.blocksdevelopers.com", changeOrigin: true },
        "/api/logic/functionapp": { target: "https://stg-os.blocksdevelopers.com", changeOrigin: true },
      },
    },
  };
});
