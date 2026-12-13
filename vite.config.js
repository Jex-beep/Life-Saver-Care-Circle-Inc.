import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  /* `npm run dev:live` (mode "live") points the dev proxy at the deployed API
     from .env.live, so the local site shows real branches and medicines.
     Only API_PROXY is read here, and it is never put in the bundle. */
  const { API_PROXY } = loadEnv(mode, process.cwd(), ['API_PROXY'])
  const target = API_PROXY || 'http://localhost:4000'

  return {
    plugins: [react()],

    server: {
      port: Number(process.env.PORT) || 5173,

      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          /* The API only allows browser calls from the real site. A proxied
             call is server-to-server, so drop the browser's Origin header. */
          configure: (proxy) => proxy.on('proxyReq', (req) => req.removeHeader('origin')),
        },
      },
    },

    build: {
      /* No public source maps: they publish readable source code. */
      sourcemap: false,
    },
  }
})
