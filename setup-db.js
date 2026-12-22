import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL);
await sql`
  CREATE TABLE IF NOT EXISTS loi_chuc (
    id         SERIAL PRIMARY KEY,
    ten        VARCHAR(100)  NOT NULL,
    loi_chuc   VARCHAR(1000) NOT NULL,
    created_at TIMESTAMPTZ   NOT NULL DEFAULT now()
  )`;
// true = hiện trên thiệp, false = riêng tư (chỉ xem ở /admin)
await sql`ALTER TABLE loi_chuc ADD COLUMN IF NOT EXISTS cong_khai BOOLEAN NOT NULL DEFAULT true`;
// Reaction cho lời chúc công khai (xóa lời chúc thì reaction tự xóa theo)
await sql`
  CREATE TABLE IF NOT EXISTS reaction_loi_chuc (
    loi_chuc_id INT         NOT NULL REFERENCES loi_chuc(id) ON DELETE CASCADE,
    loai        VARCHAR(10) NOT NULL CHECK (loai IN ('tim', 'haha', 'vo_tay', 'chuc_mung', 'thuong')),
    so_luong    INT         NOT NULL DEFAULT 0 CHECK (so_luong >= 0),
    PRIMARY KEY (loi_chuc_id, loai)
  )`;
// Bảng đã tạo trước đó: cập nhật danh sách reaction cho phép (thêm 'haha')
await sql`ALTER TABLE reaction_loi_chuc DROP CONSTRAINT IF EXISTS reaction_loi_chuc_loai_check`;
await sql`ALTER TABLE reaction_loi_chuc ADD CONSTRAINT reaction_loi_chuc_loai_check
  CHECK (loai IN ('tim', 'haha', 'vo_tay', 'chuc_mung', 'thuong'))`;
console.log("Bảng loi_chuc và reaction_loi_chuc đã sẵn sàng.");
