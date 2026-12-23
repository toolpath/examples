import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// One copy of each library the @toolpath packages share with this app, or three.js / React
// contexts split in two and the viewer draws nothing.
export const dedupe = ['react', 'react-dom', 'three', '@react-three/fiber', '@react-three/drei']

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { dedupe },
  base: './', // REQUIRED — the palette loads via file:// (BUILD-2)
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 4000,
    // The licenses of the packages bundled into dist, which ship with it in the install zip.
    license: { fileName: 'THIRD_PARTY_NOTICES.md' },
  },
})
