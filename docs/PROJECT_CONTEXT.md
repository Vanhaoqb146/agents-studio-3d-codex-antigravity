# Project Context — Văn Phòng Agents 3D (Antigravity × Codex Shared-Context Studio)

## 1. Mục tiêu thực chiến
Hợp nhất **Antigravity** (mạnh về Kiến trúc & UI/UX) và **Codex** (mạnh về Logic sâu, Backend, Test & Code Review) vào **1 cửa sổ ứng dụng duy nhất (Single Unified App)** trên máy Windows, giải quyết triệt để 2 điểm nghẽn:
1. **Chống mất ngữ cảnh khi chuyển vai**: Duy trì **Bộ nhớ Ngữ cảnh Chung 3 tầng** (`project-map.md`, `active-contracts.md`, `lockedZones` & `recentHandoffs`) nén gọn < 1.500 tokens, tự động ghi nhận kết quả bàn giao từ cả Antigravity và Codex để hai bên làm song song mà không phải đọc mò lại toàn bộ dự án.
2. **Điều phối song song trên 1 màn hình, giữ nguyên tài khoản & lịch sử gốc**:
   - **Bàn #1 (`agy-lead`)** chạy qua **Antigravity CLI chính chủ (`agy.exe` v1.5.26)** dùng chung xác thực Windows Credential Manager với Antigravity Desktop App (đổi tài khoản trên App -> lượt chạy tiếp theo trên Văn Phòng tự động nhận tài khoản mới; bấm `Làm mới` trên thanh trạng thái để cập nhật danh sách 20 Model thật), đồng bộ nối tiếp lịch sử gốc `~/.gemini/antigravity/brain/`.
   - **Bàn #2 & #3 (`codex-logic`, `codex-qa`)** điều khiển trực tiếp `codex.exe` (Model/Effort thật từ `~/.codex/`, nối tiếp lịch sử gốc `~/.codex/sessions/`).
   - Song song đó vẫn giữ **Auto-Wake Stdio MCP Bridge (`agent-studio-office`)** nếu anh muốn mở Antigravity Desktop App điều phối Văn Phòng từ ngoài.

## 2. Đội hình 3 Bàn Thực Chiến
| Mã bàn | Tên hiển thị | Động cơ | Chế độ mặc định | Vai trò thực chiến |
| :--- | :--- | :--- | :--- | :--- |
| `agy-lead` | **Antigravity Lead & UI** | `agy.exe` v1.5.26 (`stream-json`) + MCP Sync | `shared-lock` | Chat đa lượt trực tiếp ngay trong Văn Phòng (hoặc đồng bộ từ App): kiến trúc, thiết kế UI/UX, chọn 20 model thật, dán ảnh `Ctrl+V`, công bố API contract và khóa vùng file UI. |
| `codex-logic` | **Codex Core & Backend** | Codex (`codex.exe`) | `shared-lock` *(hoặc `worktree`)* | Nhận gói ngữ cảnh từ Antigravity sang để viết API, database, thuật toán, refactor sâu và unit test song song. |
| `codex-qa` | **Codex QA & Integration** | Codex (`codex-auto-review` / `read-only`) | `direct-readonly` | Thanh tra độc lập soi khớp nối UI × Logic, bắt lỗi lệch kiểu, bảo mật và regression trước khi nghiệm thu. |

## 3. Ràng buộc an toàn & Bảo vệ Quota
- **Localhost-only (`127.0.0.1:4747` & `127.0.0.1:5173`)**: Không mở ra mạng ngoài, chặn Origin lạ (`403`).
- **Chạy theo từng lượt (Per-turn spawn)**: Cả `agy.exe` và `codex.exe` đều khởi tạo sạch theo từng lượt, đảm bảo đổi tài khoản trên Desktop App có hiệu lực ngay ở lượt kế tiếp mà không giữ token cũ trong bộ nhớ.
- **Không tự ý gọi Codex ngầm**: Quy tắc toàn cục `~/.gemini/config/rules/agent-studio-office.md` chỉ cho phép Antigravity gọi `office_dispatch_codex` khi anh yêu cầu chia việc hoặc phê duyệt đề xuất.
- **Tương thích Windows PowerShell**: Luôn gọi `npm.cmd`/`npx.cmd`, ngắt tiến trình 2 tầng (`SIGINT` -> `taskkill /T /F`), và dùng hộp thoại chọn Folder gốc của Windows Explorer.

## 4. Trạng thái hiện tại
- Hoàn tất nâng cấp **1 App Hợp Nhất Antigravity CLI (`v1.5.26`) × Codex CLI (`0.174.0-alpha.17`)**: cả 3 bàn tương tác đa lượt đầy đủ trong cả view **3D Daylight** lẫn **Song Song (Split Cockpit 50/50)**, bộ nhớ ngữ cảnh 3 tầng + Zone Lock, lịch sử gốc 2 chiều, Auto-Wake MCP Bridge, với **15/15** bài kiểm thử tự động Vitest và build sản phẩm đạt 100%.
