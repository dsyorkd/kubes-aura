import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";

// In dev, proxy API and WebSocket traffic to a local pi-controller so the UI
// is same-origin, exactly as it will be when embedded in the controller binary.
const target = process.env.PI_CONTROLLER_URL ?? "http://localhost:8080";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  server: {
    port: 5173,
    proxy: {
      "/api": { target, ws: true }, // includes /api/v1/ws
      "/health": target,
      "/ready": target,
    },
  },
});
