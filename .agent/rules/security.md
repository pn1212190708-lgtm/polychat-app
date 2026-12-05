# Quy tắc Bảo mật & Quản lý Bí mật (Security Rules)

## 1. Bảo vệ API Key & Biến môi trường
- Tất cả API Key, Secret, Token, và thông tin kết nối nhạy cảm phải đặt trong file `.env.local` (hoặc biến môi trường hệ thống), **tuyệt đối không** viết trực tiếp trong source code.
- File `.gitignore` bắt buộc phải chặn `.env.local`, các file `.env*` chứa bí mật và thư mục `node_modules/`.
- Chỉ được phép commit file mẫu như `.env.example` (chỉ chứa tên biến, không chứa giá trị thật).

## 2. Kiểm tra trước khi Commit / Push lên GitHub
- Trước khi commit hoặc push, luôn kiểm tra `git status` và `git diff` để chắc chắn:
  - Không có file `.env.local` hay file chứa API Key nào được stage.
  - Không có thư mục `node_modules/` hay file build rác bị đưa lên repository.
- Nếu phát hiện bí mật đã lỡ bị commit, dừng ngay việc push, gỡ khỏi git history và xoay vòng (rotate) API Key ngay lập tức.
