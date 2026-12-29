# Technical Decisions (ADR Summary)

Tài liệu này ghi lại các quyết định kỹ thuật trọng yếu đã được kiểm chứng trên môi trường Windows thực tế của dự án trước khi viết code.

## 1. Phân loại các giải pháp & kho mã nguồn khảo sát (`repo-research`)

| Hạng mục | Ứng viên | Quyết định | Lý do ngắn gọn & Bằng chứng |
| :--- | :--- | :--- | :--- |
| **3D Agent Office mẫu** | `AgentSystemLabs/agent-office`, `lyuangg/agent-office`, `Bogdusik/AI-Office` | **REFERENCE** | Học hỏi phép ẩn dụ không gian rất tốt (mỗi dự án là 1 không gian, mỗi phiên agent là 1 bàn làm việc có đèn trạng thái + click mở bảng điều khiển). Không clone nguyên dự án vì dư thừa tích hợp (OpenClaw/Ollama/roleplay) và thiếu cơ chế điều khiển sâu + ngắt tức thì chuẩn Windows cho bộ đôi Antigravity + Codex. |
| **Kết nối Codex** | `codex app-server --stdio` (JSON-RPC 2.0) + `codex review` / `codex exec --json` | **ADOPT** | Đã xác minh binary `codex.exe` (`0.174.0-alpha.17`) có sẵn trên máy và dùng chung đăng nhập `~/.codex/auth.json` (0đ chi phí API phát sinh). Hỗ trợ tạo/tiếp tục thread, stream sự kiện chi tiết, duyệt lệnh (`on-request`), ngắt lượt chạy (`turn/interrupt`) và tự sinh TypeScript schema (`generate-ts`). |
| **Kết nối Codex qua API rời** | `openai` REST SDK trực tiếp | **REJECT** | Tốn tiền token API riêng thay vì tận dụng gói Codex sẵn có, đồng thời mất bộ công cụ sửa file/sandbox/review gốc của Codex. |
| **Kết nối Antigravity (Chủ động giao việc)** | `agy` CLI Headless (`agy -p --output-format stream-json --conversation <id>`) | **ADOPT** | Tài liệu chính thức xác nhận `agy` CLI dùng chung lớp xác thực OAuth (`unified authentication layer`) với Antigravity App trên máy. Hỗ trợ stream NDJSON thời gian thực (suy nghĩ, tool call, token), nối tiếp hội thoại và ngắt tiến trình sạch (`INTERRUPTED`). |
| **Kết nối Antigravity (Quan sát phiên App đang mở)** | Bridge đọc `transcript.jsonl` + Lifecycle `hooks.json` | **ADOPT** | Cho phép văn phòng 3D hiển thị trực tiếp cả những phiên anh đang chat trực tiếp bên trong cửa sổ Antigravity App mà không bắt buộc mọi thứ phải khởi tạo từ Web UI. |
| **Antigravity Python SDK** | `google-antigravity` (`pip`) làm driver chính | **REJECT** *(cho MVP)* | Tài liệu xác thực xác nhận SDK yêu cầu `GEMINI_API_KEY` hoặc GCP Vertex ADC tính phí riêng, không dùng chung gói OAuth cá nhân của Antigravity App. Giữ làm hướng mở rộng tùy chọn nếu sau này cần kịch bản API riêng. |
| **OpenCode CLI** | `opencode serve` | **REJECT** *(cho MVP)* | Theo yêu cầu của anh: bản free nhiều hạn chế, loại khỏi phạm vi hiện tại để dồn lực tối ưu trải nghiệm Antigravity + Codex. |
| **Chống đụng độ file khi chạy song song** | Tự động cô lập bằng **Git Worktree** (`git worktree`) theo từng Task ghi file | **ADOPT** | Giải quyết triệt để lỗi 2 agent cùng sửa 1 thư mục làm hỏng code nhau. Cho phép xem `git diff` độc lập từng bàn, bấm **Hủy nhánh** trong 1 giây nếu agent làm sai, hoặc **Merge** sạch khi duyệt. Hỗ trợ thêm chế độ `Direct / Read-only` cho các tác vụ khám phá & review không cần tạo nhánh. |
| **Engine hiển thị 3D** | **React 19 + Vite + Three.js + `@react-three/fiber` + `@react-three/drei`** | **ADOPT** | Chuẩn công nghiệp cho Web 3D hiện đại, nhẹ (<2MB nếu dựng hình học kiến trúc tinh gọn PBR), tích hợp mượt với UI React HUD. Hỗ trợ hạ FPS thông minh khi tab ẩn hoặc khi văn phòng tĩnh để tiết kiệm GPU/RAM cho IDE. |
| **Game Engine nặng** | Unity WebGL / Babylon Editor / Unreal Pixel Streaming | **REJECT** | Quá nặng RAM/GPU và thời gian tải lâu, không phù hợp làm công cụ mở thường trực cả ngày cùng VS Code / Antigravity. |
| **State Management UI** | **Zustand** + **Tailwind CSS v4** | **ADOPT** | Luồng sự kiện WebSocket từ nhiều agent bắn về liên tục; Zustand cho phép subscribe chính xác tới từng bàn/nhân vật 3D mà không gây re-render toàn bộ cây React. |
| **Backend & Lưu trữ cục bộ** | **Node.js 24 (TypeScript) + Fastify + `ws` + `node:sqlite`** | **ADOPT** | Máy đã cài sẵn Node `v24.11.1` có sẵn `node:sqlite` trong nhân — hoàn toàn không cần biên dịch C++ (`better-sqlite3` / `node-gyp`) trên Windows, khởi động tức thì, lưu trữ bền vững lịch sử task/worktree/sự kiện trong 1 file SQLite gọn sạch. |

## 2. Các đánh đổi kiến trúc quan trọng (Key Trade-offs)

1. **Ngắt tiến trình trên Windows (`Process Tree Termination`)**:
   - *Vấn đề*: Trên Windows, `childProcess.kill('SIGINT')` đôi khi chỉ dừng tiến trình cha mà để sót tiến trình con (như `node`, `pytest`, `powershell` do agent vừa gọi).
   - *Quyết định*: Cơ chế **Ngắt 2 tầng (Two-stage Interrupt)**:
     1. Gửi lệnh ngắt mềm theo giao thức (ví dụ JSON-RPC `turn/interrupt` với `codex app-server` hoặc đóng stdin/tín hiệu dừng chuẩn) với grace timeout ngắn (1.5 giây) để agent lưu trạng thái `INTERRUPTED` sạch.
     2. Nếu quá 1.5 giây hoặc người dùng bấm **Force Kill**, gọi `taskkill /PID <pid> /T /F` để dọn sạch toàn bộ cây tiến trình con trên Windows, bảo đảm dừng 100% ngay lập tức.

2. **Thẩm mỹ 3D Hiện đại nhưng Tiết kiệm GPU (Modern Architectural Low-Poly)**:
   - *Quyết định*: Dựng không gian studio hiện đại bằng vật liệu sáng gọn (sàn bê tông mài/gỗ sáng, vách kính mờ, bàn làm việc tối giản với dải đèn LED trạng thái, avatar cách điệu hiện đại sạch sẽ), kết hợp giới hạn `dpr={[1, 1.5]}` và tự động chuyển `frameloop` sang chế độ tiết kiệm (`5 FPS` hoặc `demand`) khi cửa sổ trình duyệt không được focus.
