import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'local-lodgify-calendar',
        configureServer(server) {
          server.middlewares.use('/api/lodgify-calendar', async (_request, response) => {
            if (!env.LODGIFY_ICAL_URL) {
              response.statusCode = 404
              response.end('LODGIFY_ICAL_URL no está configurada.')
              return
            }

            try {
              const feedResponse = await fetch(env.LODGIFY_ICAL_URL)
              response.statusCode = feedResponse.status
              response.setHeader('Content-Type', 'text/calendar; charset=utf-8')
              response.end(await feedResponse.text())
            } catch (error) {
              console.error('Error al consultar el feed local de Lodgify:', error)
              response.statusCode = 502
              response.end('No se pudo consultar el feed de Lodgify.')
            }
          })
        },
      },
      {
        name: 'offline-precache-manifest',
        generateBundle(_, bundle) {
          const assets = Object.keys(bundle).filter(file => file.startsWith('assets/'))
          this.emitFile({
            type: 'asset',
            fileName: 'precache-manifest.json',
            source: JSON.stringify(assets.map(file => `/${file}`)),
          })
        },
      },
    ],
  }
})