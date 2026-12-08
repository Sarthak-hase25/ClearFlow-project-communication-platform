import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'ARCHFLOW_');
  const proxy = { '/api': env.ARCHFLOW_API_PROXY_TARGET || 'http://localhost:5000' };
  return {
    plugins: [react()],
    server: { proxy, host: 'localhost', strictPort: true },
    preview: { proxy, host: 'localhost', strictPort: true },
    build: { sourcemap: false },
  };
});
