// Tạo bảng lời chúc riêng cho thiệp nhóm + một tài khoản database CHỈ có quyền trên bảng đó.
// Dùng chung database Neon với phuc_ute nhưng không đọc/sửa được bảng loi_chuc của Phúc.
//
// Cách chạy (chuỗi kết nối chủ chỉ dùng 1 lần, KHÔNG lưu vào .env):
//   OWNER_DATABASE_URL='postgresql://neondb_owner:...' npm run setup-db
// Chạy lại vẫn an toàn: bảng và dữ liệu giữ nguyên; mật khẩu nhom_app giữ nguyên nếu .env đã có DATABASE_URL
// của nhom_app (muốn đổi mật khẩu: ROTATE=1). ADMIN_PASSWORD đã có thì giữ nguyên.
import { neon } from "@neondatabase/serverless";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const ROLE = "nhom_app";
const TABLE = "loi_chuc_nhom";
const OWNER_URL = process.env.OWNER_DATABASE_URL;
if (!OWNER_URL) {
  console.error("Thiếu OWNER_DATABASE_URL (chuỗi kết nối neondb_owner).");
  process.exit(1);
}
const sql = neon(OWNER_URL);

// 1. Bảng riêng của thiệp nhóm
await sql`
  CREATE TABLE IF NOT EXISTS loi_chuc_nhom (
    id         SERIAL PRIMARY KEY,
    ten        VARCHAR(100)  NOT NULL,
    loi_chuc   VARCHAR(1000) NOT NULL,
    gui_cho    VARCHAR(10)   NOT NULL DEFAULT 'ca_ba'
               CHECK (gui_cho IN ('ca_ba', 'tien', 'phuc', 'tho')),
    cong_khai  BOOLEAN       NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ   NOT NULL DEFAULT now()
  )`;

// 1b. Bảng đếm reaction cho từng lời chúc (xóa lời chúc thì reaction tự xóa theo)
await sql`
  CREATE TABLE IF NOT EXISTS reaction_nhom (
    loi_chuc_id INT         NOT NULL REFERENCES loi_chuc_nhom(id) ON DELETE CASCADE,
    loai        VARCHAR(10) NOT NULL CHECK (loai IN ('tim', 'haha', 'vo_tay', 'chuc_mung', 'thuong')),
    so_luong    INT         NOT NULL DEFAULT 0 CHECK (so_luong >= 0),
    PRIMARY KEY (loi_chuc_id, loai)
  )`;
// Bảng đã tạo trước đó: cập nhật danh sách reaction cho phép (thêm 'haha')
await sql`ALTER TABLE reaction_nhom DROP CONSTRAINT IF EXISTS reaction_nhom_loai_check`;
await sql`ALTER TABLE reaction_nhom ADD CONSTRAINT reaction_nhom_loai_check
  CHECK (loai IN ('tim', 'haha', 'vo_tay', 'chuc_mung', 'thuong'))`;

// 2. Tài khoản riêng. Giữ mật khẩu cũ nếu .env đã có (để DATABASE_URL trên Vercel không bị hỏng).
let env = "";
try { env = await readFile(".env", "utf8"); } catch { }
const oldUrl = env.match(/^DATABASE_URL="?([^"\n]+)"?$/m)?.[1];
const keepOld = !process.env.ROTATE && oldUrl && new URL(oldUrl).username === ROLE;
const password = keepOld ? decodeURIComponent(new URL(oldUrl).password) : randomBytes(24).toString("base64url");
const [{ exists }] = await sql`SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${ROLE}) AS exists`;
// Tên role/mật khẩu không truyền được dạng tham số trong lệnh CREATE/ALTER ROLE; cả hai đều do script tự sinh.
if (!exists || !keepOld) {
  await sql(`${exists ? "ALTER" : "CREATE"} ROLE ${ROLE} WITH LOGIN PASSWORD '${password}'`);
}

// 3. Quyền: chỉ bảng loi_chuc_nhom, và chặn rõ ràng bảng loi_chuc của Phúc
await sql(`GRANT USAGE ON SCHEMA public TO ${ROLE}`);
await sql(`GRANT SELECT, INSERT, DELETE ON ${TABLE} TO ${ROLE}`);
await sql(`GRANT USAGE ON SEQUENCE ${TABLE}_id_seq TO ${ROLE}`);
await sql(`GRANT SELECT, INSERT, UPDATE ON reaction_nhom TO ${ROLE}`);
await sql(`REVOKE ALL ON TABLE loi_chuc FROM ${ROLE}`).catch(() => {});

// 4. Ghi chuỗi kết nối của nhom_app vào .env (không in ra màn hình)
const u = new URL(OWNER_URL);
u.username = ROLE;
u.password = password;
const appUrl = u.toString();

const setVar = (text, key, value) => {
  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, "m");
  return re.test(text) ? text.replace(re, line) : (text && !text.endsWith("\n") ? text + "\n" : text) + line + "\n";
};
env = setVar(env, "DATABASE_URL", `"${appUrl}"`);
if (!/^ADMIN_PASSWORD=/m.test(env)) env = setVar(env, "ADMIN_PASSWORD", `"${randomBytes(9).toString("base64url")}"`);
await writeFile(".env", env, { mode: 0o600 });

// 5. Kiểm tra bằng chính tài khoản nhom_app
const app = neon(appUrl);
const [{ n }] = await app`SELECT count(*)::int AS n FROM loi_chuc_nhom`;
await app`SELECT count(*) FROM reaction_nhom`;
let blocked = false;
try { await app`SELECT 1 FROM loi_chuc LIMIT 1`; } catch { blocked = true; }
console.log(`✅ Bảng ${TABLE} sẵn sàng (${n} lời chúc). Tài khoản ${ROLE} đã ghi vào .env.`);
console.log(blocked ? "🔒 nhom_app KHÔNG đọc được bảng loi_chuc của Phúc." : "⚠️ nhom_app vẫn đọc được bảng loi_chuc!");
if (!blocked) process.exit(1);
