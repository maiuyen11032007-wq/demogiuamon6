# Hướng dẫn Triển khai Frontend lên Vercel (`vercel_deploy/`)

Thư mục này đã được rà soát và lọc sạch (không chứa `node_modules/`, `.next/`, `.env.local`), chỉ gồm đúng các tệp mã nguồn cần thiết để triển khai lên **Vercel**.

## Bước 1: Triển khai Backend Python (Render hoặc Railway)
Vì Vercel chỉ chạy Frontend Next.js, bạn cần deploy thư mục `backend/` trước để lấy URL API:
- Đẩy repo lên GitHub.
- Trên **Render** (New Web Service) hoặc **Railway**:
  - Builder: **Docker**
  - Dockerfile Path: `backend/Dockerfile`
  - Build Context: `.` (thư mục gốc repo)
  - Lấy URL backend (ví dụ: `https://da301-api.onrender.com`).

## Bước 2: Triển khai thư mục `vercel_deploy/` lên Vercel
### Cách A: Qua GitHub + Vercel Dashboard (Khuyên dùng)
1. Đẩy thư mục `vercel_deploy/` lên GitHub (có thể là repo riêng hoặc nằm trong repo chính).
2. Vào [vercel.com/new](https://vercel.com/new) → **Import** repository.
3. Nếu nằm trong repo chung, đặt **Root Directory** = `vercel_deploy`.
4. Ở mục **Environment Variables**, thêm biến:
   - **Name**: `NEXT_PUBLIC_API_URL`
   - **Value**: URL Backend từ Bước 1 (ví dụ: `https://da301-api.onrender.com`)
5. Bấm **Deploy**.

### Cách B: Qua Vercel CLI
```powershell
cd vercel_deploy
npx vercel --prod
```
*(Nhớ thêm `NEXT_PUBLIC_API_URL` trong Project Settings → Environment Variables trên Vercel và Redeploy).*
