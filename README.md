# BẾP BÁNH BA MỠ — Online-first / Offline-ready PWA

## Đã triển khai trong bộ mã nguồn
- Supabase làm kho công thức cộng đồng dùng chung.
- IndexedDB lưu công thức đã đồng bộ, nguyên liệu cá nhân, yêu thích và hàng đợi gửi công thức.
- Đồng bộ tăng dần theo cặp `updated_at` + `id`, phân trang 500 bản ghi mỗi lượt.
- Đăng công thức instant: khi online gửi ngay; khi offline lưu hàng đợi và tự gửi khi có mạng.
- Chế độ tải ảnh light: chỉ lưu URL ảnh; ảnh tải từ Internet khi mở công thức, không tải trước vào bộ nhớ offline.
- Service worker cache giao diện ứng dụng; dữ liệu công thức được lưu trong IndexedDB.

## A. Tạo Supabase project
1. Vào https://supabase.com/ và tạo project.
2. Mở SQL Editor → New query.
3. Sao chép toàn bộ `supabase-schema.sql`, chạy (Run).
4. Vào Project Settings → API (hoặc Data API): lấy Project URL và anon/public key.
5. Mở `app.js`, thay hai dòng:
   - `PASTE_YOUR_SUPABASE_PROJECT_URL`
   - `PASTE_YOUR_SUPABASE_ANON_KEY`
   Chỉ dùng anon/publishable key ở trình duyệt. TUYỆT ĐỐI không đưa `service_role` key vào app.js.

## B. Deploy miễn phí bằng GitHub Pages
1. Tạo repository GitHub mới, ví dụ `bep-banh-ba-mo`.
2. Upload toàn bộ nội dung thư mục này lên root repository (index.html phải nằm ở root).
3. Vào Settings → Pages → Build and deployment → Deploy from a branch → `main` → `/ (root)` → Save.
4. Chờ GitHub cấp URL HTTPS dạng `https://TEN-USER.github.io/bep-banh-ba-mo/`.
5. Mở URL đó trên Safari iPhone → Share → Add to Home Screen → Add.

Có thể dùng Netlify hoặc Cloudflare Pages thay thế; phải dùng HTTPS.

## C. Cách hoạt động
- Khi mở app có mạng: tải các công thức cộng đồng mới hơn mốc `lastSync` về IndexedDB.
- Lần đầu: tải toàn bộ công thức cộng đồng theo từng trang 500 bản ghi cho đến hết. Các lượt sau dùng cursor kép `updated_at` + `id` để tránh bỏ sót khi nhiều công thức trùng timestamp.
- Khi offline: xem/tìm/lọc công thức đã tải; thêm công thức vào hàng đợi.
- Khi có mạng lại: app gửi lần lượt hàng đợi lên Supabase rồi đồng bộ thư viện.
- Hình ảnh không được tải trước. Khi offline, công thức vẫn có text nhưng ảnh online chưa từng mở sẽ không hiển thị.

## D. Kiểm thử trước khi chia sẻ
1. Cấu hình Supabase URL và anon key.
2. Mở URL deploy bằng Safari/Chrome khi online, kiểm tra trạng thái kết nối.
3. Gửi thử một công thức; kiểm tra bảng `public.recipes` trong Supabase Table Editor.
4. Mở app trên thiết bị/trình duyệt khác: công thức phải xuất hiện sau đồng bộ.
5. Mở một công thức để lưu dữ liệu; bật chế độ máy bay, tải lại app và kiểm tra công thức đã cache còn xem được.
6. Khi offline, gửi thử công thức; tắt máy bay và chờ hàng đợi tự gửi.

## E. Lưu ý bảo mật / vận hành
- Cơ chế instant + anonymous insert nghĩa là bất kỳ ai có URL đều có thể gửi dữ liệu. RLS giới hạn trường/độ dài và không cho anon sửa/xóa, nhưng chưa chống spam nâng cao. Trước khi quảng bá rộng, nên thêm CAPTCHA/Turnstile + Edge Function rate-limit, hoặc yêu cầu đăng nhập.
- Để sửa/xóa công thức, cần bổ sung vai trò quản trị và thao tác qua backend tin cậy; không cấp quyền update/delete công khai.
- Không dùng service_role key ở frontend.
- IndexedDB và cache thuộc từng trình duyệt/thiết bị; xóa dữ liệu Safari có thể xóa bản offline. Dữ liệu offline không tự đồng bộ giữa các thiết bị cho đến khi kết nối Supabase.
- `updated_at` hiện chỉ dùng đồng bộ bản ghi mới/đã cập nhật, nhưng public editing chưa bật. Nếu triển khai admin edit, cần trigger cập nhật updated_at và phân trang đầy đủ.

## F. Giới hạn phiên bản bàn giao
- Đồng bộ phân trang theo cursor kép `updated_at` + `id`; mỗi trang tối đa 500 bản ghi.
- Chế độ light lưu URL ảnh, không cache ảnh vào IndexedDB; Service Worker không cache cross-origin Supabase.
- Form cho phép thêm nguyên liệu mới vào danh mục cá nhân trên thiết bị; nguyên liệu đóng góp trong công thức được lưu kèm công thức JSONB để cộng đồng sử dụng ngay.
