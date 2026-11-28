import { DatabaseSync, SQLInputValue } from 'node:sqlite';

const db = new DatabaseSync('prisma/db.db');

/** Schema changes in order; `PRAGMA user_version` counts those applied */
const migrations = [
  // The schema as Prisma left it
  `CREATE TABLE IF NOT EXISTS "Identity" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "createdSec" INTEGER NOT NULL,
    "identity" TEXT NOT NULL,
    "alias" TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "Identity_identity_key" ON "Identity"("identity");
  CREATE UNIQUE INDEX IF NOT EXISTS "Identity_alias_key" ON "Identity"("alias");
  CREATE TABLE IF NOT EXISTS "Contact" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "addedSec" INTEGER NOT NULL,
    "ownerId" INTEGER NOT NULL,
    "identity" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    CONSTRAINT "Contact_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Identity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "Contact_ownerId_identity_key" ON "Contact"("ownerId", "identity");
  CREATE TABLE IF NOT EXISTS "Mail" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "sentSec" INTEGER NOT NULL,
    "identity" TEXT NOT NULL,
    "alias" TEXT,
    "recipientId" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "bodySig" TEXT NOT NULL,
    CONSTRAINT "Mail_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Identity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  );
  DROP TABLE IF EXISTS "_prisma_migrations";`,
];

const { user_version } = db.prepare('PRAGMA user_version').get() as {
  user_version: number;
};
for (const [i, sql] of migrations.entries()) {
  if (i < user_version) continue;
  db.exec(`BEGIN; ${sql}; PRAGMA user_version = ${i + 1}; COMMIT;`);
}

export const get = <T>(sql: string, ...params: SQLInputValue[]) =>
  db.prepare(sql).get(...params) as T | undefined;
export const all = <T>(sql: string, ...params: SQLInputValue[]) =>
  db.prepare(sql).all(...params) as T[];
export const run = (sql: string, ...params: SQLInputValue[]) =>
  db.prepare(sql).run(...params);
