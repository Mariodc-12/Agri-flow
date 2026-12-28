import "dotenv/config";
import { defineConfig } from "@prisma/config";

export default defineConfig({
  // Tell Prisma where the schema actually lives
  schema: "packages/database/prisma/schema.prisma",
  datasource: {
    // Fallback lets `prisma generate` run in CI/build without a real database.
    url: process.env.DATABASE_URL ?? "postgresql://build:build@localhost:5432/build",
  },
});