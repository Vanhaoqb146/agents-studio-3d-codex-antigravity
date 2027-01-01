# Agent Studio 3D — Trạm Điều Phối Song Song Antigravity × Codex

Trung tâm chỉ huy không gian **3D Daylight Modern Studio** kết hợp **Bàn Đôi Song Song (Split Cockpit)** và **Bộ đàm MCP tự đánh thức**, thiết kế chuyên biệt cho quy trình thực chiến hằng ngày trên máy Windows:

- **Đội hình 3 Bàn Hợp Nhất (100% tương tác ngay trong 1 cửa sổ)**:
  1. **Bàn #1 — `Antigravity Lead & UI` (`agy-lead`)**: Chạy trực tiếp qua **Antigravity CLI chính chủ (`agy.exe` v1.5.26, `--input-format stream-json --output-format stream-json`)**, dùng chung phiên đăng nhập Windows Credential Manager với Antigravity Desktop App (khi bạn đăng xuất và đăng nhập tài khoản Google mới trên Antigravity App, lượt chạy kế tiếp tự động kế thừa tài khoản mới). Hỗ trợ chọn đủ 20 Model thật từ `agy models` (`Gemini 4 Carbon/Neon/Hydrogen`, `Claude Sonnet/Opus 5.5`…), nối tiếp lịch sử gốc `~/.gemini/antigravity/brain/`, dán ảnh `Ctrl+V`, xem `Git Diff` và khóa vùng file UI đang sửa.
  2. **Bàn #2 — `Codex Core & Backend` (`codex-logic`)**: Chạy `codex.exe` trực tiếp với danh sách Model & Effort thật từ `~/.codex/` (`GPT-6.1-Sol`, `GPT-6.1 Terra`...), cày API/Database/Logic/Test song song.
  3. **Bàn #3 — `Codex QA & Integration` (`codex-qa`)**: Thanh tra độc lập (`Codex Auto Review` / *Read-only*), soi khớp nối giữa phần UI của Antigravity và phần Logic của Codex trước khi nghiệm thu.
- **Bộ nhớ Ngữ cảnh Chung 3 tầng (`<project>/.agent-studio/context/`)**:
  - Tự động tạo `project-map.md`, lưu `active-contracts.md`, `lockedZones` và tự động ghi nhật ký bàn giao (`HandoffEntry`) sau mỗi lượt chạy của cả Antigravity lẫn Codex (< 1.500 tokens) để hai bên hiểu nhau tức thì.
- **Cảnh báo Đè File (`Zone Lock`) & Cô lập `Git Worktree`**:
  - Mặc định `Shared Repo + File Zone Lock` để test chung UI × Backend trực tiếp trên `localhost`, cảnh báo đỏ ngay nếu Codex chạm vào vùng file UI Antigravity đang khóa.
  - Hỗ trợ chuyển sang `Git Worktree riêng` chỉ bằng 1 click khi cần refactor rủi ro cao.
- **Đồng bộ Lịch sử gốc cả 2 bên (`~/.gemini/antigravity/brain/` & `~/.codex/sessions/`)** + **Dán ảnh chụp màn hình `Ctrl+V`** + **Hộp thoại chọn Folder gốc Windows Explorer** + **Nút đỏ `NGẮT NGAY`** (2 tầng `SIGINT` -> `taskkill /T /F`).

## Yêu cầu hệ thống & Cài đặt nhanh
- **Hệ điều hành**: Windows 10/11
- **Runtime**: Node.js 22+ (kèm `npm.cmd`)
- **CLI Agents**:
  - `agy` CLI (hoặc Antigravity Desktop App đã đăng nhập)
  - `codex` CLI (đã đăng nhập qua `~/.codex/`)

```powershell
git clone https://github.com/Vanhaoqb146/agents-studio-3d-codex-antigravity.git
cd agents-studio-3d-codex-antigravity
npm.cmd install
```

## Khởi động & Sử dụng hằng ngày

### 1. Đăng ký Bộ đàm MCP cho Antigravity (chỉ cần chạy 1 lần)
```powershell
npm.cmd run setup:mcp
```
*(An toàn tuyệt đối: tự tạo bản sao lưu `.bak`, giữ nguyên mọi MCP server hiện có, đồng thời cài quy tắc bảo vệ quota `~/.gemini/config/rules/agent-studio-office.md`. Nếu muốn gắn thêm vào `~/.codex/config.toml`, chạy `npm.cmd run setup:mcp:codex`).*

### 2. Mở Văn Phòng 3D để sử dụng hằng ngày (Production App)
- **Mở không hiện cửa sổ dòng lệnh (khuyên dùng)**: Chạy `npm.cmd run shortcut:desktop` để tạo icon **Agent Studio 3D** ngoài Desktop Windows. Khi bấm icon ngoài Desktop, phần mềm mở thẳng cửa sổ ứng dụng độc lập (không hiện terminal), và khi bạn đóng cửa sổ phần mềm thì server cũng tự động tắt theo sau ~4 giây.
- **Mở kèm cửa sổ log để theo dõi**: Click đúp file [`start-studio.cmd`](./start-studio.cmd) hoặc chạy `npm.cmd start` trong PowerShell (phục vụ tại **http://127.0.0.1:4747**).
- Chế độ lập trình (hot-reload Vite): chạy `npm.cmd run dev` (mở `http://127.0.0.1:5173`).

> **Tự đánh thức (Auto-Wake MCP)**: Nếu bạn mở Antigravity App trước mà quên bật `start-studio.cmd`, ngay khi Antigravity gọi công cụ Văn Phòng, `packages/mcp-bridge` tự động đánh thức Server chạy ngầm trong ~1 giây.

## Lệnh kiểm tra & Build
```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

## Tài liệu Kiến trúc & Ngữ cảnh
- [Ngữ cảnh & Luồng nghiệp vụ (`docs/PROJECT_CONTEXT.md`)](./docs/PROJECT_CONTEXT.md)
- [Kiến trúc hệ thống & Ranh giới module (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)
- [Quyết định kỹ thuật (`docs/DECISIONS.md`)](./docs/DECISIONS.md)
