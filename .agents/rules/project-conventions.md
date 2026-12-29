# Project Rules — Agent Studio 3D (Windows Local Command Center)

Các quy tắc đặc thù riêng cho dự án `12.Van_Phong_Agents` (bổ sung cho Universal Engineering Rules):

1. **Tương thích Windows PowerShell ExecutionPolicy**:
   - Trên máy phát triển này, PowerShell chặn các wrapper `.ps1` (`npm.ps1`, `npx.ps1`). Mọi script hoặc lệnh terminal gọi từ PowerShell phải dùng `npm.cmd`, `npx.cmd`, hoặc đường dẫn `.exe` tường minh.
   - Khi ngắt (Interrupt) một tiến trình agent trên Windows, luôn phải có bước bảo hiểm dọn sạch cả cây tiến trình con (`taskkill /PID <pid> /T /F`) nếu tín hiệu ngắt mềm quá hạn timeout, tuyệt đối không để sót tiến trình mồ côi khóa file Git.

2. **Ranh giới Bảo mật Localhost**:
   - Orchestrator Server chỉ được phép bind vào `127.0.0.1` (tuyệt đối không mặc định `0.0.0.0`) và phải xác thực `Origin` / local session token cho mọi request ghi hoặc WebSocket vì hệ thống điều khiển các CLI agent có quyền thao tác file cục bộ.
   - Không bao giờ đọc, in ra log hay lưu nội dung của `~/.codex/auth.json` hoặc token xác thực của Antigravity.

3. **Cô lập Adapter & Hiệu năng Cảnh 3D**:
   - Chỉ tập trung vào 2 runtime chính là **Antigravity** và **Codex** thông qua hợp đồng `AgentRuntimeAdapter` thống nhất; không đưa đặc thù giao thức CLI vào tầng UI hoặc tầng Domain.
   - Cảnh 3D (`@react-three/fiber`) là công cụ mở thường trực hằng ngày cùng IDE: phải giới hạn `dpr` hợp lý (`[1, 1.5]`), ưu tiên vật liệu/hình học kiến trúc hiện đại nhẹ, và bắt buộc hạ tần suất render khi tab trình duyệt bị ẩn (`document.hidden`).
   - Không tạo hội thoại "nhập vai tán gẫu" giữa các AI gây tiêu tốn quota; mọi phối hợp giữa các bàn phải dựa trên dữ liệu công việc tường minh (`TaskBrief`, `GitDiff`, `ReviewReport`).
