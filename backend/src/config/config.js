if (!process.env.NEON_URI) {
  throw new Error("NEON_URI is not defined in .env");
}

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is not defined in .env");
}

const config = {
  NEON_URI: process.env.NEON_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
};

module.exports = config;
