import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL);
const REACTIONS = ["tim", "haha", "vo_tay", "chuc_mung", "thuong"];

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw || "{}");
}

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(data));
}

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      // Kèm số reaction của từng lời chúc: { tim: 3, vo_tay: 1, ... }
      const rows = await sql`
        SELECT l.id, l.ten, l.loi_chuc, l.created_at,
               coalesce(jsonb_object_agg(r.loai, r.so_luong) FILTER (WHERE r.so_luong > 0), '{}'::jsonb) AS reactions
        FROM loi_chuc l
        LEFT JOIN reaction_loi_chuc r ON r.loi_chuc_id = l.id
        WHERE l.cong_khai
        GROUP BY l.id
        ORDER BY l.created_at DESC LIMIT 100`;
      return send(res, 200, rows);
    }

    if (req.method === "POST") {
      let body;
      try { body = await readBody(req); } catch { return send(res, 400, { error: "Dữ liệu không hợp lệ." }); }
      const ten = String(body.ten ?? "").trim();
      const loiChuc = String(body.loi_chuc ?? "").trim();
      const congKhai = body.cong_khai !== false; // mặc định công khai
      if (!ten || !loiChuc) return send(res, 400, { error: "Vui lòng nhập tên và lời chúc." });
      if (ten.length > 100 || loiChuc.length > 1000) return send(res, 400, { error: "Tên tối đa 100 ký tự, lời chúc tối đa 1000 ký tự." });

      const [row] = await sql`
        INSERT INTO loi_chuc (ten, loi_chuc, cong_khai) VALUES (${ten}, ${loiChuc}, ${congKhai})
        RETURNING id, ten, loi_chuc, created_at, cong_khai`;
      // Lời chúc riêng tư: không trả id ra trình duyệt
      return send(res, 201, row.cong_khai ? { ...row, reactions: {} } : { ...row, id: undefined });
    }

    // Thả / bỏ reaction: { id, loai, delta: 1 | -1 } (chỉ cho lời chúc công khai)
    if (req.method === "PATCH") {
      let body;
      try { body = await readBody(req); } catch { return send(res, 400, { error: "Dữ liệu không hợp lệ." }); }
      const id = Number(body.id);
      const loai = body.loai;
      const delta = body.delta === -1 ? -1 : 1;
      if (!Number.isInteger(id) || id <= 0 || !REACTIONS.includes(loai)) return send(res, 400, { error: "Dữ liệu không hợp lệ." });

      const rows = delta === 1
        ? await sql`
            INSERT INTO reaction_loi_chuc (loi_chuc_id, loai, so_luong)
            SELECT id, ${loai}, 1 FROM loi_chuc WHERE id = ${id} AND cong_khai
            ON CONFLICT (loi_chuc_id, loai) DO UPDATE SET so_luong = reaction_loi_chuc.so_luong + 1
            RETURNING so_luong`
        : await sql`
            UPDATE reaction_loi_chuc SET so_luong = greatest(so_luong - 1, 0)
            WHERE loi_chuc_id = ${id} AND loai = ${loai}
            RETURNING so_luong`;
      if (!rows.length && delta === 1) return send(res, 404, { error: "Không tìm thấy lời chúc." });
      return send(res, 200, { id, loai, so_luong: rows[0]?.so_luong ?? 0 });
    }

    res.setHeader("Allow", "GET, POST, PATCH");
    return send(res, 405, { error: "Method not allowed" });
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: "Lỗi máy chủ, vui lòng thử lại sau." });
  }
}
