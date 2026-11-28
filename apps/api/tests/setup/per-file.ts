import { afterAll } from 'vitest';
import { migrator, resetDatabase } from '../helpers/db.js';

// Each test file starts from an empty data set (reference data from migrations is kept).
await resetDatabase();

afterAll(async () => {
  await migrator.$disconnect();
});
