# Thiệp tốt nghiệp UTE K22 – Tiến · Phúc · Thọ

Thiệp dạng sổ lật trang + trang gửi lời chúc (Neon Postgres).

- Chạy trên máy: `npm run dev` -> http://localhost:3001 (có live reload)
- Deploy: tạo một project Vercel riêng trỏ vào thư mục này.

## Lời chúc (database)

Dùng chung database Neon với `phuc_ute` nhưng tách riêng:
- Bảng `loi_chuc_nhom` (cột `gui_cho`: `ca_ba` / `tien` / `phuc` / `tho`).
- Tài khoản database `nhom_app` chỉ có quyền SELECT/INSERT/DELETE trên bảng này,
  không đọc được bảng `loi_chuc` của Phúc.

Thiết lập lần đầu (hoặc đổi mật khẩu `nhom_app`):

    OWNER_DATABASE_URL='postgresql://neondb_owner:...' npm run setup-db

Script ghi `DATABASE_URL` (tài khoản `nhom_app`) vào `.env` (và `ADMIN_PASSWORD` nếu chưa có).
Chuỗi kết nối `neondb_owner` không được lưu lại.

Biến môi trường cần khai báo trên Vercel: `DATABASE_URL`, `ADMIN_PASSWORD`.

Trang quản lý: `/admin`, đăng nhập bằng `ADMIN_PASSWORD`; xem/lọc theo người nhận và xóa lời chúc.
