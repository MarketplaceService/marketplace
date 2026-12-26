// pnpm seed:customer [số lượng] — mỗi lần tạo khách mới trên DB local.
import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";
import { v7 as uuidv7 } from "uuid";

const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME } = process.env;
if (!["localhost", "127.0.0.1", "::1"].includes(DB_HOST) || !DB_NAME) {
  throw new Error("Chỉ tạo khách trên database local đã khai báo trong .env.dev.");
}

const count = Number(process.argv[2] ?? 1);
if (process.argv.length > 3 || !Number.isSafeInteger(count) || count < 1) {
  throw new Error("Cách dùng: pnpm seed:customer [số nguyên dương]");
}

const client = new Client({
  host: DB_HOST,
  port: Number(DB_PORT),
  user: DB_USERNAME,
  password: DB_PASSWORD,
  database: DB_NAME,
});

// Chỉ dùng chung mật khẩu trong một lần chạy, không lưu mật khẩu rõ vào file.
const password = "Demo9!" + randomBytes(9).toString("base64url");
const emails = [];
await client.connect();
try {
  await client.query("BEGIN");
  for (let i = 0; i < count; i++) {
    const id = uuidv7();
    const suffix = id.slice(-10);
    const email = `khach-${suffix}@servigo.test`;
    await client.query(
      `INSERT INTO "user" (id, name, email, email_verified, role)
       VALUES ($1, $2, $3, true, 'customer')`,
      [id, `Khách Demo ${suffix}`, email],
    );
    await client.query(
      `INSERT INTO account (id, user_id, account_id, provider_id, password)
       VALUES ($1, $2, $3, 'credential', $4)`,
      [uuidv7(), id, id, await hashPassword(password)],
    );
    emails.push(email);
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}

console.log(emails.join("\n"));
console.log("Mật khẩu demo cho lần tạo này:", password);
