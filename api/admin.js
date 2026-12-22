// Đăng nhập bằng ADMIN_PASSWORD (trong .env / biến môi trường Vercel) để xem và xóa toàn bộ lời chúc của thiệp nhóm.
import { neon } from "@neondatabase/serverless";
import { timingSafeEqual, createHash } from "node:crypto";

const sql = neon(process.env.DATABASE_URL);

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

// So sánh mật khẩu an toàn (không lộ độ dài / thời gian)
function checkPassword(given) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof given !== "string") return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (!checkPassword(req.headers["x-admin-password"])) {
    await new Promise(r => setTimeout(r, 800)); // làm chậm đoán mò
    return send(res, 401, { error: "Sai mật khẩu." });
  }

  try {
    if (req.method === "GET") {
      const [summary] = await sql`
        SELECT
          count(*)::int AS total,
          count(DISTINCT lower(trim(ten)))::int AS nguoi_gui,
          count(*) FILTER (WHERE NOT cong_khai)::int AS rieng_tu,
          count(*) FILTER (
            WHERE (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
                = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
          )::int AS hom_nay
        FROM loi_chuc_nhom`;
      const theoNgay = await sql`
        SELECT to_char((created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS ngay,
               count(*)::int AS so_luong
        FROM loi_chuc_nhom
        GROUP BY 1 ORDER BY 1 DESC LIMIT 30`;
      const all = await sql`
        SELECT id, ten, loi_chuc, gui_cho, cong_khai, created_at FROM loi_chuc_nhom
        ORDER BY created_at DESC`;
      return send(res, 200, { summary, theoNgay: theoNgay.reverse(), all });
    }

    if (req.method === "DELETE") {
      const id = Number(new URL(req.url, "http://x").searchParams.get("id"));
      if (!Number.isInteger(id) || id <= 0) return send(res, 400, { error: "id không hợp lệ." });
      const rows = await sql`
        DELETE FROM loi_chuc_nhom WHERE id = ${id} RETURNING id`;
      return rows.length ? send(res, 200, { deleted: id }) : send(res, 404, { error: "Không tìm thấy lời chúc." });
    }

    res.setHeader("Allow", "GET, DELETE");
    return send(res, 405, { error: "Method not allowed" });
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: "Lỗi máy chủ." });
  }
}
