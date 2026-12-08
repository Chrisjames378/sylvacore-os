import app from "../server.js";

// Let Express parse JSON request bodies itself.
export const config = {
  api: {
    bodyParser: false,
  },
};

// Vercel serves the Vite dist assets from the CDN and routes /api/* here.
export default app;
