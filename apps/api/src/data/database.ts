import { ApiError } from "../middleware/error";
import { prepareView } from "./views";
import postgres from "postgres";
import { z } from "zod";
import bcrypt from "bcryptjs";
import type { Request, RequestHandler, Response, NextFunction } from "express";
import { env } from "../config/env";
import * as seed from "./demoData";

if (!env.DATABASE_URL) throw new Error("Set DATABASE_URL before starting the API");
const url = new URL(env.DATABASE_URL);
if (url.hostname.endsWith(".neon.tech")) {
  // Postgres.js sends unrecognized query parameters as server settings.
  url.searchParams.delete("channel_binding");
  url.searchParams.set("sslmode", "verify-full");
}
if (url.searchParams.get("schema") === "public") url.searchParams.delete("schema");
const sql = postgres(url.toString(), { max: 3, idle_timeout: 15, prepare: false, connect_timeout: 12 });
export type Account = Omit<seed.DemoUser, "password"> & { passwordHash: string; disabled?: boolean; version?: number; permissions?: import("@lela/shared").Permission[] };
const initial = {
  ...seed.moduleData, timetable: seed.timetable, students: seed.students, teachers: seed.teachers,
  finance: seed.finance, auditLogs: seed.auditLogs, expenses: seed.expenses,
  paymentTransactions: seed.paymentTransactions, users: [] as Account[],
  paymentRequests: [] as Record<string, unknown>[]
};
type Collections = typeof initial;
export type School = Collections & { moduleData: typeof seed.moduleData };

export async function initialize() {
  await sql.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(742601)`;
    await tx`CREATE TABLE IF NOT EXISTS lela_collections (
      name text PRIMARY KEY, records jsonb NOT NULL CHECK (jsonb_typeof(records) = 'array')
    )`;
    if (env.NODE_ENV === "production" && (env.JWT_SECRET.length < 32 || /^(replace-with|development-secret)/.test(env.JWT_SECRET)))
      throw new Error("Provide a private JWT_SECRET of at least 32 characters");
    const existing = await tx`SELECT name FROM lela_collections`;
    if (existing.length) {
      if (Object.keys(initial).some(key => !existing.some(row => row.name === key)))
        throw new Error("Incomplete school database. Check migrations before starting.");
      if (env.NODE_ENV === "production") {
        const [row] = await tx`SELECT records FROM lela_collections WHERE name = 'users'`;
        if (row.records.some((user: Account) => seed.demoUsers.some(item => item.id === user.id)))
          throw new Error("Use a separate production database without demo accounts");
      }
      return;
    }
    const demo = env.NODE_ENV !== "production" && process.env.SEED_DEMO === "true";
    // A fresh live database needs private credentials, never the public demo passwords.
    const profiles = demo ? seed.demoUsers : z.array(z.object({
      id: z.string().min(1), name: z.string().min(1), email: z.string().email(),
      role: z.enum(["ADMIN", "PRINCIPAL", "DEPUTY_PRINCIPAL", "ACCOUNTANT", "LIBRARIAN", "TEACHER"]),
      avatarInitials: z.string(), password: z.string().min(12)
    })).refine(rows => rows.some(row => row.role === "ADMIN"), "Include an administrator in INITIAL_USERS")
      .parse(JSON.parse(process.env.INITIAL_USERS || "[]"));
    const users = profiles.map(({password, ...profile}) => ({
      ...profile, passwordHash: bcrypt.hashSync(password, 10)
    }));
    for (const [key, defaults] of Object.entries(initial)) {
      const records = key === "users" ? users : demo ? defaults : [];
      await tx`INSERT INTO lela_collections VALUES (${key}, ${JSON.stringify(records)}::text::jsonb)`;
    }
  });
}

export async function accounts(): Promise<Account[]> {
  const [row] = await sql`SELECT records FROM lela_collections WHERE name = 'users'`;
  return row.records;
}

// Each request gets its own snapshot. Lock in stable order before computing balances or IDs.
async function snapshot(tx: postgres.Sql | postgres.TransactionSql, lock: boolean): Promise<School> {
  const rows = await tx`SELECT name, records FROM lela_collections
    WHERE name <> 'users' OR ${lock} ORDER BY name ${lock ? tx`FOR UPDATE` : tx``}`;
  const data = Object.fromEntries(rows.map(row => [row.name, row.records])) as Collections;
  const moduleData = Object.fromEntries(Object.keys(seed.moduleData).map(key =>
    [key, data[key as seed.DemoModuleKey]])) as typeof seed.moduleData;
  return {...data, moduleData};
}

export function read(handler: (school: School, req: Request, res: Response, next: NextFunction) => unknown): RequestHandler {
  return async (req, res, next) => {
    try { handler(prepareView(await snapshot(sql, false), req.user!), req, res, next); }
    catch (error) { next(error); }
  };
}

export function write(status: number, change: (school: School, req: Request) => object): RequestHandler {
  return async (req, res, next) => {
    try {
      const data = await sql.begin(async tx => {
        const school = await snapshot(tx, true);
        const actor = school.users.find(u=>u.id===req.user?.id);
        if (!actor || actor.disabled || (actor.version??0)!==(req.user?.version??0)) throw new ApiError(401,"Session expired. Sign in again.");
        const keys = Object.keys(initial) as (keyof Collections)[];
        const before = keys.map(key => JSON.stringify(school[key]));
        const result = change(school, req);
        for (const [i, key] of keys.entries()) {
          const value = JSON.stringify(school[key]);
          if (value !== before[i]) {
            const updated = await tx`UPDATE lela_collections SET records = ${value}::text::jsonb WHERE name = ${key}`;
            if (updated.count !== 1) throw new Error("Missing school collection");
          }
        }
        return result;
      });
      res.status(status).json({data});
    } catch (error) { next(error); }
  };
}

// A single statement captures a consistent snapshot, including account hashes.
export async function backupText() {
  const [row] = await sql`SELECT jsonb_object_agg(name,records)::text AS payload,
    (SELECT count(*) FROM pg_tables WHERE schemaname='public') AS tables
    FROM public.lela_collections`;
  if (Number(row.tables)!==1 || !row.payload) throw Error("Review backup schema");
  const data=JSON.parse(row.payload);
  if (!Object.keys(initial).every(k=>Array.isArray(data[k])) || !data.users.some((u:Account)=>u.role==="ADMIN" && !u.disabled))
    throw Error("Incomplete backup");
  return String(row.payload);
}
