import { defineConfig } from 'vite';

// Relative base so the built folder works from any path or static host.
export default defineConfig({ base: './', server: { port: 5183 } });
