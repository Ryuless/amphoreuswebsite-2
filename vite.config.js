import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import mongoApiHandler from './api/db.js';

function mongoDevApiPlugin() {
  const attachMiddleware = (server, mode) => {
    const env = loadEnv(mode || 'development', process.cwd(), '');
    if (env.MONGODB_URI && !process.env.MONGODB_URI) {
      process.env.MONGODB_URI = env.MONGODB_URI;
    }
    if (env.MONGODB_DB_NAME && !process.env.MONGODB_DB_NAME) {
      process.env.MONGODB_DB_NAME = env.MONGODB_DB_NAME;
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
