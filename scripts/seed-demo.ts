// pnpm db:seed: replaces the demo profiles in DATABASE_URL with a fresh year.
import "dotenv/config";

import { db } from "~/server/db";
import { DEMO_PERSONAS } from "~/server/demo/personas";
import { seedDemo } from "~/server/demo/seed";

await seedDemo(db);
for (const p of DEMO_PERSONAS) {
  console.log(`Seeded http://localhost:3000/${p.handle}`);
}
process.exit(0);
