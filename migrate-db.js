// Chuyển toàn bộ lời chúc từ database cũ sang database mới.
// Cách dùng: thêm vào .env
//   OLD_DATABASE_URL=...   (database cũ, us-east-2)
//   NEW_DATABASE_URL=...   (database mới, Singapore)
// rồi chạy: npm run migrate-db
// Chạy lại nhiều lần vẫn an toàn: dòng nào đã có (trùng id) sẽ được bỏ qua.
// Script chỉ ĐỌC database cũ, không xoá hay sửa gì ở đó.
import { neon } from "@neondatabase/serverless";

const { OLD_DATABASE_URL, NEW_DATABASE_URL } = process.env;
if (!OLD_DATABASE_URL || !NEW_DATABASE_URL) {
  console.error("Thiếu OLD_DATABASE_URL hoặc NEW_DATABASE_URL trong .env");
  process.exit(1);
}
if (OLD_DATABASE_URL === NEW_DATABASE_URL) {
  console.error("OLD_DATABASE_URL và NEW_DATABASE_URL đang giống nhau.");
  process.exit(1);
}

const oldDb = neon(OLD_DATABASE_URL);
const newDb = neon(NEW_DATABASE_URL);

// 1. Tạo bảng ở database mới (giống setup-db.js)
await newDb`
  CREATE TABLE IF NOT EXISTS loi_chuc (
    id         SERIAL PRIMARY KEY,
    ten        VARCHAR(100)  NOT NULL,
    loi_chuc   VARCHAR(1000) NOT NULL,
    created_at TIMESTAMPTZ   NOT NULL DEFAULT now()
  )`;
await newDb`ALTER TABLE loi_chuc ADD COLUMN IF NOT EXISTS cong_khai BOOLEAN NOT NULL DEFAULT true`;

// 2. Đọc dữ liệu cũ
const rows = await oldDb`
  SELECT id, ten, loi_chuc, created_at, cong_khai FROM loi_chuc ORDER BY id`;
console.log(`Database cũ có ${rows.length} lời chúc.`);

// 3. Chép sang, theo từng đợt 500 dòng
let inserted = 0;
for (let i = 0; i < rows.length; i += 500) {
  const batch = rows.slice(i, i + 500);
  const result = await newDb`
    INSERT INTO loi_chuc (id, ten, loi_chuc, created_at, cong_khai)
    SELECT * FROM unnest(
      ${batch.map(r => r.id)}::int[],
      ${batch.map(r => r.ten)}::varchar[],
      ${batch.map(r => r.loi_chuc)}::varchar[],
      ${batch.map(r => new Date(r.created_at).toISOString())}::timestamptz[],
      ${batch.map(r => r.cong_khai)}::boolean[]
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING id`;
  inserted += result.length;
}

// 4. Đặt lại bộ đếm id để lời chúc mới không bị trùng id
await newDb`
  SELECT setval(pg_get_serial_sequence('loi_chuc', 'id'),
                coalesce((SELECT max(id) FROM loi_chuc), 0) + 1, false)`;

// 5. Kiểm tra lại
const [{ total }] = await newDb`SELECT count(*)::int AS total FROM loi_chuc`;
const [{ missing }] = await newDb`
  SELECT count(*)::int AS missing
  FROM unnest(${rows.map(r => r.id)}::int[]) AS old(id)
  WHERE NOT EXISTS (SELECT 1 FROM loi_chuc l WHERE l.id = old.id)`;

console.log(`Đã chép thêm ${inserted} dòng (bỏ qua ${rows.length - inserted} dòng đã có).`);
console.log(`Database mới hiện có ${total} lời chúc.`);
if (missing > 0) {
  console.error(`⚠️ Còn ${missing} dòng chưa có ở database mới.`);
  process.exit(1);
}
console.log("✅ Xong. Đổi DATABASE_URL sang database mới (trong .env và trên Vercel).");
