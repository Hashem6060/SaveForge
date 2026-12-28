import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Tauri's own channel between the window and Rust; meaningless in a browser build.
const IPC = process.env.TAURI_ENV_PLATFORM ? " ipc: http://ipc.localhost" : "";

// Saves never leave the machine: the built page may only load and contact its own origin.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  `connect-src 'self'${IPC}`,
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

/** Only in the build: the dev server relies on inline scripts and styles. */
const contentSecurityPolicy: Plugin = {
  name: "content-security-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
      injectTo: "head-prepend",
    },
  ],
};

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), contentSecurityPolicy],
});
