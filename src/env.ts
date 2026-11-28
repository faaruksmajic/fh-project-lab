import { z } from "zod";

type RawEnv = Record<string, string | undefined>;

/**
 * Local-only shortcut that skips the password sign-in and allows the in-memory store.
 * It can never be active in a production build or anywhere on Vercel.
 */
export function isDevBypassAllowed(raw: RawEnv = process.env): boolean {
  if (raw.VERCEL) return false;
  if (raw.NODE_ENV === "production") return false;
  return raw.AUTH_DEV_BYPASS === "1";
}

const authSchema = z.object({
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  APP_PASSWORD: z.string().min(8, "APP_PASSWORD must be at least 8 characters"),
});

export type AppEnv = {
  store: "postgres" | "memory";
  devBypass: boolean;
  AUTH_SECRET?: string;
  APP_PASSWORD?: string;
  /** Postgres connection string; `DATABASE_URL` from the Vercel Neon integration, or `POSTGRES_URL`. */
  DATABASE_URL?: string;
};

/** The Neon integration injects `DATABASE_URL`; `POSTGRES_URL` is accepted as a fallback. */
export function databaseUrl(raw: RawEnv = process.env): string | undefined {
  return raw.DATABASE_URL?.trim() || raw.POSTGRES_URL?.trim() || undefined;
}

/** The in-memory store never runs on Vercel or in a production build. */
function isLocalDev(raw: RawEnv): boolean {
  return !raw.VERCEL && raw.NODE_ENV !== "production";
}

export function parseEnv(raw: RawEnv = process.env): AppEnv {
  const devBypass = isDevBypassAllowed(raw);
  const wantsMemory = raw.FAKTURE_STORE === "memory";

  if (wantsMemory && !isLocalDev(raw)) {
    throw new Error("FAKTURE_STORE=memory is only allowed in local development, never on Vercel or in production");
  }

  if (devBypass && wantsMemory) return { store: "memory", devBypass: true };
  if (wantsMemory) {
    // Real sign-in against the memory store, to try users and access locally.
    const parsed = authSchema.safeParse(raw);
    if (!parsed.success) throw new Error(`Invalid environment: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
    return { store: "memory", devBypass: false, ...parsed.data };
  }

  const missing: string[] = [];
  const url = databaseUrl(raw);
  if (!url) missing.push("DATABASE_URL");

  let auth: z.infer<typeof authSchema> | undefined;
  if (!devBypass) {
    const parsed = authSchema.safeParse(raw);
    if (parsed.success) auth = parsed.data;
    else missing.push(...parsed.error.issues.map((i) => i.path.join(".")));
  }

  if (missing.length > 0) throw new Error(`Invalid environment: ${missing.join(", ")}`);
  return { store: "postgres", devBypass, DATABASE_URL: url, ...auth };
}

let cached: AppEnv | undefined;

export function env(): AppEnv {
  if (!cached) cached = parseEnv();
  return cached;
}
