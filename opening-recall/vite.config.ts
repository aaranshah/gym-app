import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const GOOGLE_FONTS =
  '<link rel="preconnect" href="https://fonts.googleapis.com">\n' +
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&family=Schibsted+Grotesk:wght@500..900&display=swap">';

// `vite build --mode artifact` makes the hosted single-page build: Google Fonts and the CDN engine.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    {
      name: 'artifact-fonts',
      transformIndexHtml: (html) => (mode === 'artifact' ? html.replace('</title>', `</title>\n    ${GOOGLE_FONTS}`) : html),
    },
  ],
  publicDir: mode === 'artifact' ? false : 'public',
  build: mode === 'artifact' ? { outDir: 'dist-artifact', assetsInlineLimit: 0 } : {},
}));
