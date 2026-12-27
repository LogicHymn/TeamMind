const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function connectToDB() {
  try {
    await prisma.$connect();
    console.log("Connected to Neon PostgreSQL (Prisma)");
  } catch (error) {
    console.error("Database connection failed:", error.message);
    process.exit(1);
  }
}

module.exports = { prisma, connectToDB };
