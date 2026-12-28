// The standalone server and Vercel share the same Express routes.
module.exports = async function handler(req, res) {
  try {
    const { app, ready } = require("../apps/api/dist/server.cjs");
    await ready();
    return app(req, res);
  } catch (error) {
    console.error("School startup failed", error.name, error.code, error.stack?.split("\n").filter(line=>line.trim().startsWith("at ")).slice(0,3));
    if (process.env.WEB_ORIGIN) res.setHeader("Access-Control-Allow-Origin",process.env.WEB_ORIGIN);
    res.statusCode = 503;
    res.setHeader("Cache-Control", "no-store");
    res.end("School database unavailable");
  }
};
