import { createPool } from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', '.env') });

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL not found in .env');
  process.exit(1);
}

const pool = createPool({ uri: DATABASE_URL });

const name = process.argv[2];
const email = process.argv[3];
const password = process.argv[4];

if (!name || !email || !password) {
  console.error('Usage: node create-admin.mjs "Name" "email" "password"');
  process.exit(1);
}

const passwordHash = await bcrypt.hash(password, 12);

await pool.execute(
  `INSERT INTO app_users (name, email, passwordHash, role, isActive, createdAt, updatedAt)
   VALUES (?, ?, ?, 'administrador', 1, NOW(), NOW())
   ON DUPLICATE KEY UPDATE
     name = VALUES(name),
     passwordHash = VALUES(passwordHash),
     role = 'administrador',
     isActive = 1`,
  [name, email.toLowerCase().trim(), passwordHash]
);

console.log(`✅ Admin user created: ${email}`);
await pool.end();
