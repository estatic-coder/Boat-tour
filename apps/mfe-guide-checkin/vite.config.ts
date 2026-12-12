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
      name: 'mfe_guide_checkin',
      filename: 'remoteEntry.js',
      exposes: {
        './GuideCheckinApp': './src/GuideCheckinApp.tsx',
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
  server: { port: 5176, cors: true },
  preview: { port: 5176, cors: true },
});
