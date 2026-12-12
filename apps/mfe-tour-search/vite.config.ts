import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import federation from '@originjs/vite-plugin-federation';

const SHARED_SINGLETONS = {
  react: { singleton: true, requiredVersion: '^18.3.1' },
  'react-dom': { singleton: true, requiredVersion: '^18.3.1' },
  'react-router-dom': { singleton: true, requiredVersion: '^6.28.0' },
  '@excursions/ui-kit': { singleton: true, requiredVersion: '^0.1.0' },
};

export default defineConfig({
  plugins: [
    react(),
    federation({
      name: 'mfe_tour_search',
      filename: 'remoteEntry.js',
      exposes: {
        './TourSearchApp': './src/TourSearchApp.tsx',
      },
      shared: SHARED_SINGLETONS as any,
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
