export default {
  schema: "./src/shared/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: Deno.env.get("ADMIN_DATABASE_URL") ??
      Deno.env.get("DATABASE_URL") ??
      "postgres://postgres:postgres@localhost:5432/finance_app",
  },
};
