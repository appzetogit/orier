// Usage: ADMIN_PASSWORD='...' node --env-file=.env src/cli/create-admin.ts owner@orier.app "Full Name" Owner
import { C, mongo, uuid7 } from '../lib/db.ts';
import { hashPassword } from '../lib/password.ts';

const [email, name, role = 'Owner'] = process.argv.slice(2);
const password = process.env.ADMIN_PASSWORD ?? '';
if (!email || !name || !['Owner', 'Moderator', 'Support'].includes(role) || password.length < 10) {
  console.error('Usage: ADMIN_PASSWORD=<10+ chars> create-admin.ts <email> <name> [Owner|Moderator|Support]');
  process.exit(1);
}
const emailLower = email.toLowerCase();
await C.admins.updateOne(
  { emailLower },
  { $set: { name, role, passwordHash: await hashPassword(password), disabled: false }, $setOnInsert: { _id: uuid7(), email: emailLower, lastSeenAt: null } },
  { upsert: true },
);
console.log(`admin ${email} (${role}) ready`);
await mongo.close();
