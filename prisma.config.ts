import "dotenv/config";
import { defineConfig, env } from "@prisma/config";

export default defineConfig({
  // Tell Prisma where the schema actually lives
  schema: "packages/database/prisma/schema.prisma",
  datasource: {
    url: env("DATABASE_URL"),
  },
});