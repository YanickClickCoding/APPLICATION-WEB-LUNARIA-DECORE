import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    // Découpe les grosses dépendances en chunks séparés (mis en cache par le
    // navigateur et rechargés seulement s'ils changent) → 1er chargement plus léger.
    // Vite 8 = Rolldown : on utilise output.advancedChunks (et non manualChunks).
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            { name: 'react-vendor', test: /node_modules\/(react|react-dom|react-router|react-router-dom)\// },
            { name: 'motion', test: /node_modules\/framer-motion\// },
            { name: 'charts', test: /node_modules\/(recharts|d3-|victory-)/ },
          ],
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
  server: {
    // DEV UNIQUEMENT : expose le serveur sur le réseau local (Wi-Fi) pour
    // tester depuis un téléphone via l'URL « Network » affichée au démarrage.
    // Sans effet en production (le build statique ne lance pas ce serveur).
    host: true,
    port: 5173,
    proxy: {
      // Le backend a globalPrefix 'api' → on garde /api (pas de rewrite)
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      // Images téléversées en local (stockage disque sans Cloudinary)
      '/uploads': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      // WebSocket de la messagerie temps réel (socket.io) — proxifié pour
      // fonctionner aussi depuis un téléphone via l'URL réseau de Vite.
      '/socket.io': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
