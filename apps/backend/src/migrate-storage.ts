import { migrateLegacyFiles } from './files/legacy-file-migration.js';
import { Database } from './infrastructure/database.js';
const db = new Database();
try {
  await db.onModuleInit();
  await migrateLegacyFiles(db);
  console.log('Workspace storage migration complete. Original files preserved.');
} finally {
  await db.$disconnect();
}
