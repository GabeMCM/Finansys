import { z } from "zod";
import { parseCidrOrIp } from "../shared/http/client-ip.ts";

const EnvSchema = z.object({
  APP_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8000),
  DATABASE_URL: z.string().min(1),
  ADMIN_DATABASE_URL: z.string().min(1).optional(),
  JWT_SECRET: z.string().min(
    32,
    "JWT_SECRET deve possuir ao menos 32 caracteres.",
  ),
  JWT_ISSUER: z.string().min(1).default("controle-financeiro"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  STORAGE_DIR: z.string().default("./storage"),
  FX_SYNC_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  TRUSTED_PROXY_IPS: z.string().default(""),
  ENABLE_RATE_LIMIT_IN_TEST: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export type RawAppConfig = z.infer<typeof EnvSchema>;

export interface AppConfig extends RawAppConfig {
  readonly allowedOrigins: readonly string[];
  readonly trustedProxyRanges: readonly string[];
}

const FORBIDDEN_PROD_DB_PASSWORDS = new Set([
  "",
  "finance_app_dev_password",
  "postgres",
  "password",
  "admin",
  "123456",
  "12345678",
  "changeme",
]);

export function parseAllowedOrigins(
  corsOriginRaw: string,
  appEnv: RawAppConfig["APP_ENV"],
): string[] {
  const items = corsOriginRaw
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  if (appEnv === "production") {
    if (items.length === 0) {
      throw new Error(
        "Configuração inválida em produção: CORS_ORIGIN deve conter ao menos uma origem HTTPS.",
      );
    }
    for (const origin of items) {
      if (origin === "*") {
        throw new Error(
          "Configuração inválida em produção: CORS_ORIGIN não pode conter '*'.",
        );
      }
      let parsed: URL;
      try {
        parsed = new URL(origin);
      } catch {
        throw new Error(
          `Configuração inválida em produção: origem CORS inválida "${origin}".`,
        );
      }
      if (parsed.protocol !== "https:") {
        throw new Error(
          `Configuração inválida em produção: origem CORS "${origin}" deve usar HTTPS.`,
        );
      }
    }
  }

  return items;
}

export function parseTrustedProxyRanges(raw: string): string[] {
  const items = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const item of items) {
    if (!parseCidrOrIp(item)) {
      throw new Error(
        `Configuração inválida: TRUSTED_PROXY_IPS contém IP/CIDR inválido "${item}".`,
      );
    }
  }
  return items;
}

function validateProductionConfig(config: RawAppConfig): void {
  let dbUrl: URL;
  try {
    dbUrl = new URL(config.DATABASE_URL);
  } catch {
    throw new Error(
      "Configuração inválida em produção: DATABASE_URL não é uma URL PostgreSQL válida.",
    );
  }

  const dbPass = decodeURIComponent(dbUrl.password ?? "");
  if (FORBIDDEN_PROD_DB_PASSWORDS.has(dbPass) || dbPass.length < 16) {
    throw new Error(
      "Configuração inválida em produção: senha de DATABASE_URL ausente, padrão de desenvolvimento ou com menos de 16 caracteres.",
    );
  }

  const jwtLower = config.JWT_SECRET.toLowerCase();
  if (
    jwtLower.includes("dev-only") ||
    jwtLower.includes("change-this") ||
    new Set(config.JWT_SECRET).size < 8
  ) {
    throw new Error(
      "Configuração inválida em produção: JWT_SECRET utiliza valor padrão de desenvolvimento ou baixa entropia.",
    );
  }

  if (!config.COOKIE_SECURE) {
    throw new Error(
      "Configuração inválida em produção: COOKIE_SECURE deve ser obrigatoriamente 'true'.",
    );
  }
}

export function loadConfig(
  overrides?: Partial<Record<string, string>>,
): AppConfig {
  const raw: Record<string, string | undefined> = {
    APP_ENV: Deno.env.get("APP_ENV"),
    PORT: Deno.env.get("PORT"),
    DATABASE_URL: Deno.env.get("DATABASE_URL"),
    ADMIN_DATABASE_URL: Deno.env.get("ADMIN_DATABASE_URL"),
    JWT_SECRET: Deno.env.get("JWT_SECRET"),
    JWT_ISSUER: Deno.env.get("JWT_ISSUER"),
    CORS_ORIGIN: Deno.env.get("CORS_ORIGIN"),
    COOKIE_SECURE: Deno.env.get("COOKIE_SECURE"),
    STORAGE_DIR: Deno.env.get("STORAGE_DIR"),
    FX_SYNC_ENABLED: Deno.env.get("FX_SYNC_ENABLED"),
    TRUSTED_PROXY_IPS: Deno.env.get("TRUSTED_PROXY_IPS"),
    ENABLE_RATE_LIMIT_IN_TEST: Deno.env.get("ENABLE_RATE_LIMIT_IN_TEST"),
    ...overrides,
  };

  if (raw.APP_ENV !== "production") {
    raw.DATABASE_URL ??=
      "postgres://finance_app:finance_app_dev_password@localhost:5432/controle_financeiro";
    raw.JWT_SECRET ??=
      "dev-only-jwt-secret-please-override-in-production-32bytes";
  }

  const parsed = EnvSchema.parse(raw);
  const allowedOrigins = parseAllowedOrigins(
    parsed.CORS_ORIGIN,
    parsed.APP_ENV,
  );
  const trustedProxyRanges = parseTrustedProxyRanges(parsed.TRUSTED_PROXY_IPS);

  if (parsed.APP_ENV === "production") {
    validateProductionConfig(parsed);
  }

  return {
    ...parsed,
    allowedOrigins,
    trustedProxyRanges,
  };
}
