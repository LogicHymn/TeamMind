if (!process.env.NEON_URI) {
  throw new Error("NEON_URI is not defined in .env");
}

const config = {
  NEON_URI: process.env.NEON_URI,
  JWT_SECRET: process.env.JWT_SECRET,
};

module.exports = config;
