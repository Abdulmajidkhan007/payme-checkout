import { sql } from "drizzle-orm";
import { getDatabase } from "../src/db/client";
import { products } from "../src/db/schema";
import { seedProducts } from "../src/lib/catalog";

const { client, db } = getDatabase();
await db
  .insert(products)
  .values([...seedProducts])
  .onConflictDoUpdate({
    target: products.id,
    set: {
      name: sql`excluded.name`,
      description: sql`excluded.description`,
      priceTiyin: sql`excluded.price_tiyin`,
    },
  });
await client.end();
console.log(`Seeded ${seedProducts.length} products`);
