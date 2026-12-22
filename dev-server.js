// Chạy thử trên máy: npm run dev  ->  http://localhost:3000
// Có live reload: lưu file HTML/ảnh/nhạc -> trình duyệt tự tải lại;
// sửa dev-server.js hoặc api/*.js -> server tự khởi động lại (node --watch).
import http from "node:http";
import { watch } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import wishes from "./api/wishes.js";
import admin from "./api/admin.js";

const PORT = process.env.PORT || 3000;
const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Chỉ phục vụ các loại file tĩnh này (không bao giờ .env, .js, .json…)
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".css": "text/css; charset=utf-8",
};
const BLOCKED_DIRS = ["api", "node_modules"];

// ===== Live reload (chỉ dùng khi chạy trên máy) =====
const LIVERELOAD = process.env.LIVERELOAD !== "0"; // LIVERELOAD=0 để tắt
const SERVER_ID = Date.now().toString(36); // đổi mỗi lần server khởi động lại
const clients = new Set();

const RELOAD_SNIPPET = `
<script>
  // live reload – chỉ có khi chạy npm run dev
  (() => {
    let serverId = null;
    const es = new EventSource("/__livereload");
    es.addEventListener("hello", e => {
      if (serverId && serverId !== e.data) location.reload(); // server vừa khởi động lại
      serverId = e.data;
    });
    es.addEventListener("reload", () => location.reload());
  })();
</script>`;

function broadcastReload(file) {
  console.log(`↻ ${file} thay đổi -> tải lại trình duyệt (${clients.size} tab)`);
  for (const res of clients) res.write(`event: reload\ndata: ${file}\n\n`);
}

let timer;
watch(ROOT, { recursive: true }, (_event, filename) => {
  if (!filename) return;
  const parts = filename.split(path.sep);
  if (parts.some(p => p.startsWith(".")) || BLOCKED_DIRS.includes(parts[0])) return;
  if (!TYPES[path.extname(filename).toLowerCase()]) return;
  clearTimeout(timer); // gom nhiều lần lưu liên tiếp thành 1 lần tải lại
  timer = setTimeout(() => broadcastReload(filename), 120);
});

http.createServer(async (req, res) => {
  if (req.url.startsWith("/api/wishes")) return wishes(req, res);
  if (req.url.startsWith("/api/admin")) return admin(req, res);

  if (req.url === "/__livereload") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write(`retry: 500\nevent: hello\ndata: ${SERVER_ID}\n\n`);
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }

  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split("?")[0]); } catch { urlPath = ""; }
  if (urlPath === "/") urlPath = "/index.html";
  if (!path.extname(urlPath)) urlPath += ".html"; // /admin -> /admin.html (giống cleanUrls của Vercel)

  const filePath = path.join(ROOT, urlPath);
  const rel = path.relative(ROOT, filePath);
  const type = TYPES[path.extname(filePath).toLowerCase()];
  const blocked =
    !type ||
    rel.startsWith("..") || path.isAbsolute(rel) ||
    rel.split(path.sep).some(part => part.startsWith(".")) ||
    BLOCKED_DIRS.includes(rel.split(path.sep)[0]);

  if (!blocked) {
    try {
      let data = await readFile(filePath);
      if (LIVERELOAD && type.startsWith("text/html")) {
        const html = data.toString("utf8");
        data = html.includes("</body>")
          ? html.replace(/<\/body>(?![\s\S]*<\/body>)/, RELOAD_SNIPPET + "\n</body>")
          : html + RELOAD_SNIPPET;
      }
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "no-store");
      return res.end(data);
    } catch { /* không có file -> 404 */ }
  }
  res.statusCode = 404;
  res.end("Not found");
}).listen(PORT, () => console.log(`Mở http://localhost:${PORT}`));
