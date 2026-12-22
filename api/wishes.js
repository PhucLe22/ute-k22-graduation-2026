import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL);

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
      const rows = await sql`
        SELECT ten, loi_chuc, created_at FROM loi_chuc
        WHERE cong_khai
        ORDER BY created_at DESC LIMIT 100`;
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
        RETURNING ten, loi_chuc, created_at, cong_khai`;
      return send(res, 201, row);
    }

    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed" });
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: "Lỗi máy chủ, vui lòng thử lại sau." });
  }
}
