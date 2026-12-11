import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

function createDb() {
  const client = postgres(getEnv().DATABASE_URL, { max: 10 });
  return { client, db: drizzle(client, { schema }) };
}

type Database = ReturnType<typeof createDb>;

const globalForDb = globalThis as unknown as { __paymeDb?: Database };

/** Lazily created singleton (survives Next.js dev hot reloads). */
export function getDatabase(): Database {
  globalForDb.__paymeDb ??= createDb();
  return globalForDb.__paymeDb;
}

export function getDb(): Database["db"] {
  return getDatabase().db;
}

export type Db = Database["db"];
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
