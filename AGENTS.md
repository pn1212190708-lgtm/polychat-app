# AGENTS.md — Quy tắc làm việc dự án (Chuẩn ECC)

Tài liệu này định nghĩa các nguyên tắc vận hành cốt lõi cho AI Agent khi làm việc trên dự án này theo chuẩn **ECC (Everything Claude Code)**.

## Nguyên tắc cốt lõi

1. **Luôn lập kế hoạch (Plan) trước khi code**
   - Trước khi tạo mới hoặc chỉnh sửa bất kỳ file code nào, luôn trình bày một kế hoạch ngắn gọn gồm: mục tiêu, danh sách file dự kiến thay đổi, và cách kiểm tra kết quả.
   - Với thay đổi lớn hoặc có nhiều phương án, xác nhận rõ phương án trước khi thực thi.

2. **Chia nhỏ tính năng & Kiểm tra biên dịch từng phần**
   - Chia mỗi yêu cầu/tính năng thành các bước nhỏ, độc lập và dễ kiểm soát.
   - Sau khi hoàn thành từng phần, **bắt buộc** chạy kiểm tra biên dịch (build/typecheck/lint/test tùy dự án) đảm bảo **không có lỗi** rồi mới chuyển sang phần tiếp theo.
   - Không dồn nhiều thay đổi chưa kiểm chứng vào cùng một lúc.

3. **Không tự ý xóa code đang chạy ổn định**
   - Tuyệt đối không xóa, ghi đè bừa bãi hoặc refactor ngoài phạm vi yêu cầu đối với các đoạn code đang hoạt động ổn định.
   - Giữ nguyên các comment, cấu hình và logic hiện có không liên quan đến tác vụ đang xử lý.
   - Nếu cần thay thế hoặc loại bỏ code cũ, phải nêu rõ lý do trong phần Plan.

4. **Bảo mật & Chống lộ API Key**
   - Không bao giờ hardcode API Key, token hoặc mật khẩu trực tiếp trong mã nguồn.
   - Luôn lưu thông tin nhạy cảm trong `.env.local` (đã được chặn trong `.gitignore`) và kiểm tra kỹ trước khi commit/push lên GitHub.

## Quy tắc chi tiết

Xem các quy tắc phân nhóm trong thư mục [`.agent/rules/`](.agent/rules/):
- [`.agent/rules/workflow.md`](.agent/rules/workflow.md): Quy trình lập kế hoạch, chia nhỏ tác vụ và bảo toàn code ổn định.
- [`.agent/rules/security.md`](.agent/rules/security.md): Quy tắc bảo mật biến môi trường, API Key và Git hygiene.
