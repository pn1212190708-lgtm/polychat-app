# Quy tắc Quy trình Làm việc (ECC Workflow)

## 1. Lập kế hoạch trước khi thực thi (Plan First)
- Luôn viết một bản **Plan ngắn gọn** trước khi tạo mới hoặc sửa code:
  - **Mục tiêu**: Giải quyết vấn đề gì / thêm tính năng gì.
  - **Phạm vi thay đổi**: Liệt kê các file dự kiến tạo hoặc chỉnh sửa.
  - **Bước kiểm tra**: Lệnh biên dịch/build/test sẽ chạy để xác nhận.
- Không viết code ngay lập tức khi chưa xác định rõ phạm vi tác động.

## 2. Chia nhỏ tính năng & Kiểm tra biên dịch liên tục
- Tách công việc thành từng phần nhỏ, mỗi phần có thể biên dịch và kiểm chứng độc lập.
- Quy trình lặp cho từng phần:
  1. Triển khai phần việc nhỏ nhất có giá trị.
  2. Chạy lệnh kiểm tra biên dịch (ví dụ: `npm run build`, `tsc --noEmit`, `npm test`, v.v.).
  3. Xác nhận **0 lỗi biên dịch** trước khi chuyển sang phần tiếp theo.
- Nếu phát sinh lỗi biên dịch ở phần hiện tại, dừng lại sửa dứt điểm trước khi làm tiếp.

## 3. Bảo toàn code đang chạy ổn định
- **Không tự ý xóa** hàm, module, cấu hình hoặc đoạn logic đang hoạt động ổn định nếu không thuộc phạm vi yêu cầu.
- Chỉ chỉnh sửa đúng những dòng cần thiết (minimal diff).
- Không tự ý tái cấu trúc (refactor) diện rộng hoặc đổi định dạng toàn bộ file không liên quan.
- Nếu phát hiện code cũ cần gỡ bỏ để hoàn thành yêu cầu, phải ghi rõ trong Plan trước khi thực hiện.
