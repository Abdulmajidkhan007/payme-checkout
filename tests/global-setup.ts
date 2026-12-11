import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { TEST_DATABASE_URL } from "./test-env";

/** Applies the real SQL migrations once before the whole run. */
export default async function setup(): Promise<void> {
  const client = postgres(TEST_DATABASE_URL, { max: 1 });
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  await client.end();
}
