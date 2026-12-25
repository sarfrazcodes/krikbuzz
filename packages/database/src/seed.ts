import { db } from "./index";
import { seedDemo } from "./demo";
try {
  await seedDemo();
} finally {
  await db.$disconnect();
}
