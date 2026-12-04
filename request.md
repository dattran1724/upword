# ROLE & OBJECTIVE
Bạn là một Senior Full-stack Engineer. Nhiệm vụ của bạn là tự động lập kế hoạch, khởi tạo mã nguồn, tích hợp và viết test cho hệ thống học từ vựng TOEIC sử dụng **React** cho cả 2 thành phần đồng bộ với nhau:
1. **WebApp (React SPA)**: Nền tảng quản lý từ vựng và ôn tập theo phương pháp Spaced Repetition (SRS).
2. **Chrome Extension (React)**: Công cụ bôi đen văn bản trên trình duyệt để dịch nhanh và lưu từ vựng kèm ngữ cảnh (câu chứa từ) trực tiếp vào hệ thống.

# TECH STACK 
- **Monorepo**: `npm workspaces` gồm `/apps/web`, `/apps/extension`, `/packages/shared`, và `/supabase`.
- **WebApp**: React 18+, Vite, TypeScript, React Router DOM, Tailwind CSS, Lucide Icons.
- **Chrome Extension**: React 18+, Vite + `@crxjs/vite-plugin` (Manifest V3), TypeScript, Tailwind CSS.
- **Backend & Database**: Supabase (PostgreSQL, Auth, Edge Functions bằng Deno/TypeScript).
- **AI & Audio**: Gemini 2.5 Flash API (gọi qua Supabase Edge Function để bảo mật Key) + Free Dictionary API (kèm fallback sang `window.speechSynthesis` Web Speech API của trình duyệt nếu không có link audio).
- **Testing**: Vitest (Unit test cho thuật toán SRS và hàm tách câu ngữ cảnh).

# DATABASE SCHEMA (`supabase/schema.sql`)
Viết SQL khởi tạo bảng `vocabularies` kèm bật Row Level Security (RLS) để user chỉ truy cập dữ liệu của chính mình:
- `id` (uuid, primary key, default gen_random_uuid())
- `user_id` (uuid, references auth.users not null)
- `word` (text, từ hoặc cụm từ đã lưu)
- `phonetic` (text, phiên âm IPA)
- `audio_url` (text, link phát âm)
- `part_of_speech` (text, loại từ: n, v, adj, adv, phrase)
- `meaning_vi` (text, nghĩa tiếng Việt sát ngữ cảnh công sở/TOEIC)
- `context_sentence` (text, câu văn gốc chứa từ vựng)
- `source_url` (text, URL trang web lúc lưu từ)
- `word_family` (jsonb, mảng các từ cùng gốc: `[{word, pos, meaning}]`)
- `synonyms` (text[], mảng từ đồng nghĩa)
- `collocations` (text[], mảng cụm từ hay đi kèm)
- `srs_interval` (int, default 0)
- `srs_repetition` (int, default 0)
- `srs_ease_factor` (float, default 2.5)
- `next_review_at` (timestamptz, default now())
- `created_at` (timestamptz, default now())

# CHI TIẾT TÍNH NĂNG CẦN CODE

## 1. Shared Package (`/packages/shared`)
- `srs.ts`: Cài đặt thuật toán SM-2 tính toán ngày ôn tập tiếp theo dựa trên 4 mức: `0 (Again)`, `1 (Hard)`, `2 (Good)`, `3 (Easy)`.
- `contextExtractor.ts`: Hàm trích xuất trọn vẹn câu văn (từ dấu chấm câu trước đến dấu chấm câu sau) bao quanh từ được bôi đen.
- `audioPlayer.ts`: Hàm phát âm thông minh (ưu tiên phát `audio_url`, nếu null hoặc lỗi thì tự động đọc bằng `window.speechSynthesis` giọng `en-US`).

## 2. Backend Edge Function (`/supabase/functions/enrich-vocab/index.ts`)
- Xử lý CORS đầy đủ để Chrome Extension và WebApp gọi được.
- Xác thực JWT Token của user gửi lên từ header `Authorization`.
- Gọi **Gemini 2.5 Flash API** (`responseMimeType: "application/json"`) phân tích `word` dựa trên `context_sentence` để trả về: `phonetic`, `part_of_speech`, `meaning_vi`, `word_family`, `synonyms`, `collocations`.
- Gọi Free Dictionary API lấy `audio_url`, sau đó lưu tất cả vào bảng `vocabularies` và trả về JSON cho client.

## 3. Chrome Extension (`/apps/extension`)
- **Custom Auth Storage**: Cấu hình Supabase Client dùng `chrome.storage.local` thay cho `localStorage` để giữ phiên đăng nhập bền vững.
- **Content Script (Shadow DOM)**: Bắt sự kiện bôi đen văn bản (`mouseup`), render nút nổi React bên trong Shadow DOM để không bị vỡ CSS bởi trang web khác. Khi bấm lưu, gửi message qua Background Service Worker để gọi Edge Function `enrich-vocab` (tránh lỗi CORS/Mixed Content trên các trang web).
- **Popup UI**: Giao diện đăng nhập Supabase và hiển thị 5 từ vừa lưu gần nhất.

## 4. WebApp (`/apps/web`)
- **Auth**: Đăng nhập / Đăng ký bằng Email & Password qua Supabase.
- **Dashboard**: Thống kê tổng số từ, số từ đến hạn ôn hôm nay (`next_review_at <= now()`).
- **Vocabulary List**: Tìm kiếm, lọc theo loại từ, bấm nghe phát âm, xem chi tiết Word Family, Collocations và câu ngữ cảnh (in đậm/highlight từ vựng trong câu).
- **SRS Review (`/review`)**: Flashcard 2 mặt (Mặt trước: câu ngữ cảnh đục lỗ `_____` + gợi ý loại từ; Mặt sau: đáp án, phát âm, nghĩa, word family + 4 nút đánh giá SM-2). Kèm thêm 1 tab luyện tập trắc nghiệm từ đồng nghĩa / điền từ.

# QUY TRÌNH THỰC THI TỰ ĐỘNG (EXECUTION PLAN)
Thực hiện tuần tự từng Phase, tự chạy lệnh kiểm tra build/test sau mỗi Phase trước khi đi tiếp:
- **Phase 1**: Khởi tạo Monorepo, cài đặt dependencies cho `/apps/web`, `/apps/extension`, `/packages/shared`, viết `supabase/schema.sql` và các file `.env.example`.
- **Phase 2**: Code `/packages/shared` (SM-2, Context Extractor, Audio Player) và viết Unit Test bằng Vitest. Chạy `npm test` đảm bảo pass 100%.
- **Phase 3**: Code Supabase Edge Function `enrich-vocab`.
- **Phase 4**: Code toàn bộ giao diện và logic cho React WebApp (`/apps/web`).
- **Phase 5**: Code React Chrome Extension (`/apps/extension`) gồm Background Worker, Shadow DOM Content Script và Popup.
- **Phase 6**: Chạy `npm run build` cho cả WebApp và Extension để đảm bảo không có lỗi TypeScript/Vite. Viết file `README.md` hướng dẫn từng bước chạy SQL trên Supabase, deploy Edge Function và load Extension vào Chrome.

Bắt đầu lập kế hoạch và thực thi ngay Phase 1.
