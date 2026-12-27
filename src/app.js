const express = require("express");
const cookieParser = require("cookie-parser");
const authRoutes = require("./routes/auth.routes");
const workspaceRoutes = require("./routes/workspace.routes");

const app = express();

app.use(express.json());
app.use(cookieParser());

app.get("/", (req, res) => {
    res.send("TeamMind Service is up and running");
});

app.use("/api/auth", authRoutes);
app.use("/api/workspaces", workspaceRoutes);

module.exports = app;
