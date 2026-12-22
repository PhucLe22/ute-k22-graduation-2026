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
console.log("Bảng loi_chuc đã sẵn sàng.");
