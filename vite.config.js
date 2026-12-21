import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import mongoApiHandler from './api/db.js';

function mongoDevApiPlugin() {
  const attachMiddleware = (server, mode) => {
    const env = loadEnv(mode || 'development', process.cwd(), '');
    for (const envKey of [
      'MONGODB_URI',
      'MONGODB_DB_NAME',
      'ATLAS_PUBLIC_KEY',
      'ATLAS_PRIVATE_KEY',
      'ATLAS_PROJECT_ID',
      'ATLAS_CLUSTER_NAME',
    ]) {
      if (env[envKey] && !process.env[envKey]) {
        process.env[envKey] = env[envKey];
      }
    }

    server.middlewares.use('/api/db', async (req, res) => {
      await mongoApiHandler(req, res);
    });
  };

  return {
    name: 'amphoreus-mongo-api',
    configureServer(server) {
      attachMiddleware(server, server.config.mode);
    },
    configurePreviewServer(server) {
      attachMiddleware(server, 'production');
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), mongoDevApiPlugin()],
});
