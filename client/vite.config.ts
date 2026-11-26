import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite build and dev-server configuration
export default defineConfig({
  // Enable React Fast Refresh and JSX transform
  plugins: [react()],
  server: {
    // Default local development port
    port: 5173,
  },
  build: {
    // Allow slightly larger vendor bundles cleanly
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // Split heavy third-party libraries into dedicated cacheable chunks for Vercel
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-charts': ['recharts'],
          'vendor-xlsx': ['xlsx'],
          'vendor-supabase': ['@supabase/supabase-js'],
        },
      },
    },
  },
});
