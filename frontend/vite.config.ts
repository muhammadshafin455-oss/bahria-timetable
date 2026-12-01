import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The backend normally runs on port 8000; set API_PORT to point the dev server elsewhere.
const apiPort = process.env.API_PORT ?? "8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { "/api": `http://127.0.0.1:${apiPort}` },
  },
});
