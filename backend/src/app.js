const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const config = require("./config/config");
const { requireProxySecret } = require("./middlewares/proxySecret.middleware");
const authRoutes = require("./routes/auth.routes");
const workspaceRoutes = require("./routes/workspace.routes");

const app = express();

// Set explicit numeric hop count after verifying req.ip on Vercel -> Render (never "true")
if (config.TRUST_PROXY > 0) {
  app.set("trust proxy", config.TRUST_PROXY);
}

app.use(helmet());

// Allow React frontend (localhost:5173) to call backend with httpOnly cookies
app.use(
  cors({
    origin: config.CLIENT_URL,
    credentials: true,
  })
);

app.use(express.json());
app.use(cookieParser());

// Health check stays reachable directly (e.g. Render health checks)
app.get("/", (req, res) => {
  res.send("TeamMind Service is up and running");
});

// Reject direct origin requests to /api when PROXY_SECRET is configured
app.use("/api", requireProxySecret);

// Temporary opt-in endpoint to calibrate TRUST_PROXY hop count after deployment.
// Enable with ENABLE_IP_DEBUG=true, inspect response, set TRUST_PROXY, then disable immediately.
if (config.ENABLE_IP_DEBUG) {
  app.get("/api/debug/ip", (req, res) => {
    res.json({
      ip: req.ip,
      ips: req.ips,
      xForwardedFor: req.headers["x-forwarded-for"] || null,
      trustProxy: app.get("trust proxy"),
    });
  });
}

app.use("/api/auth", authRoutes);
app.use("/api/workspaces", workspaceRoutes);

module.exports = app;
