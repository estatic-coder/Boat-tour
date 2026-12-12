import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import federation from '@originjs/vite-plugin-federation';

export default defineConfig({
  plugins: [
    react(),
    federation({
      name: 'mfe_tour_search',
      filename: 'remoteEntry.js',
      exposes: {
        './TourSearchApp': './src/TourSearchApp.tsx',
      },
      shared: ['react', 'react-dom'],
    }),
  ],
  build: {
    modulePreload: false,
    target: 'esnext',
    minify: false,
    cssCodeSplit: false,
  },
  server: { port: 5174, cors: true },
  preview: { port: 5174, cors: true },
});
