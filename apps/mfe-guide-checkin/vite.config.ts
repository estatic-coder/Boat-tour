import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import federation from '@originjs/vite-plugin-federation';

export default defineConfig({
  plugins: [
    react(),
    federation({
      name: 'mfe_guide_checkin',
      filename: 'remoteEntry.js',
      exposes: {
        './GuideCheckinApp': './src/GuideCheckinApp.tsx',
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
  server: { port: 5176, cors: true },
  preview: { port: 5176, cors: true },
});
