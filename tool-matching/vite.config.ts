import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, process.cwd()).VITE_TOOLPATH_API_URL
  return {
    plugins: [tailwindcss()],
    // One React for the page and every package, including ones linked from another checkout.
    resolve: { dedupe: ['react', 'react-dom'] },
    server: {
      // An API key only answers the browser origins it allows, so the dev server makes the calls.
      // The tool library is read in the browser and needs no API.
      proxy: target ? { '/v1': { target, changeOrigin: true } } : {},
    },
  }
})
