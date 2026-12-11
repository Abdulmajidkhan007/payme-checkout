import { migrate } from "drizzle-orm/postgres-js/migrator";
import { getDatabase } from "../src/db/client";

const { client, db } = getDatabase();
await migrate(db, { migrationsFolder: "./drizzle" });
await client.end();
console.log("Migrations applied");
