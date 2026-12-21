# HỘI LÀNG — Board game online phong vị Việt

Website tĩnh có thể triển khai lên **GitHub Pages**. Firebase đảm nhiệm đăng nhập Google và đồng bộ dữ liệu/phòng chơi.

## Có gì trong bộ mã nguồn?

- Giao diện responsive, bảng màu giấy dó — đỏ son — xanh chàm — vàng đất.
- Hình vector tự thiết kế, lấy cảm hứng từ tranh dân gian Đông Hồ (không sao chép một tác phẩm cụ thể).
- Đăng nhập Google bằng Firebase Authentication.
- Tạo phòng, tham gia bằng mã 6 ký tự và đồng bộ thời gian thực qua Cloud Firestore.
- Ba trò chơi: Cờ Ngũ Hành (2 người), Lật Ô Hoa Sen (2–4 người), Bài Sắc Màu (2–4 người).
- Khu quản trị chủ website: thống kê phòng, thông báo toàn trang, xem và đóng phòng.
- Firestore Security Rules để giới hạn dữ liệu và quyền chủ website.

> Đây là website client-side. Quy tắc trò chơi chạy trên trình duyệt và Firestore đồng bộ trạng thái; bản này chưa có máy chủ chống gian lận chuyên dụng. Không dùng nó để xử lý thông tin nhạy cảm hoặc giao dịch có giá trị.

---

## A. Tạo Firebase

1. Vào [Firebase Console](https://console.firebase.google.com/) và tạo một project.
2. Thêm ứng dụng Web (biểu tượng `</>`). Sao chép Firebase web config.
3. Mở **Authentication → Sign-in method** và bật **Google**.
4. Trong Authentication → Settings → Authorized domains, thêm domain GitHub Pages của bạn, ví dụ `ten-github.github.io`.
5. Tạo **Cloud Firestore** database.
6. Mở `firebase-config.js` và thay toàn bộ giá trị `YOUR_...` bằng cấu hình web vừa lấy.
7. Đăng nhập website lần đầu bằng tài khoản Google mà bạn muốn làm chủ website.
8. Trong Firebase Console → Authentication → Users, sao chép **UID** của tài khoản đó.
9. Thay `REPLACE_WITH_OWNER_UID` trong cả `firebase-config.js` và `firestore.rules` bằng UID vừa sao chép.
10. Mở Firestore → Rules, dán nội dung file `firestore.rules` và bấm Publish.

**Quan trọng:** Không để `REPLACE_WITH_OWNER_UID` trong rules khi phát hành. Không bật Firestore test mode cho website công khai. Firebase web API key là cấu hình client công khai; quyền truy cập phải được bảo vệ bằng Authentication và Security Rules.

### Cấu trúc dữ liệu Firestore

- `users/{uid}`: hồ sơ hiển thị của người chơi.
- `rooms/{roomCode}`: trạng thái phòng, danh sách người chơi và tiến trình game.
- `siteConfig/public`: thông báo chung và thiết lập giao diện công khai.

## B. Đưa lên GitHub Pages

1. Tạo repository GitHub, ví dụ `hoi-lang-boardgame`.
2. Tải toàn bộ nội dung thư mục này lên repository (giữ nguyên cấu trúc, bao gồm thư mục `assets`).
3. Vào **Settings → Pages**.
4. Trong **Build and deployment**, chọn **Deploy from a branch**.
5. Chọn branch `main`, folder `/ (root)`, rồi Save.
6. Đợi GitHub Pages xuất bản và mở URL được cung cấp.
7. Quay lại Firebase Authentication → Authorized domains, bảo đảm domain GitHub Pages đang có trong danh sách.

Có thể dùng GitHub Actions workflow ở `.github/workflows/pages.yml` (đã kèm) hoặc chọn triển khai từ branch như bước trên.

## C. Cách dùng

1. Mở website và đăng nhập Google.
2. Chọn một trò chơi rồi chọn tạo phòng.
3. Sao chép mã phòng gửi cho bạn bè.
4. Người còn lại đăng nhập, nhập mã và tham gia.
5. Chủ website sẽ thấy khu **Bàn quản lý Hội Làng** khi đăng nhập đúng UID đã cấu hình.

## D. Khu quản trị

- Thống kê số phòng gần đây, phòng đang chờ và phòng đang chơi.
- Đăng/gỡ thông báo toàn website.
- Xem các phòng gần đây và đóng phòng khi cần.

Quyền admin được kiểm tra tại Firestore Rules bằng UID; điều kiện hiển thị giao diện admin trong JavaScript chỉ là tiện ích giao diện, không phải lớp bảo mật.

## E. Giới hạn và phần có thể nâng cấp

- GitHub Pages là hosting tĩnh; không chạy PHP/Node server-side. Firebase cung cấp dịch vụ đăng nhập và dữ liệu.
- Chưa có chat, voice, hệ thống bạn bè, hồ sơ thành tích dài hạn hay chống gian lận phía máy chủ.
- Nếu cần xác thực luật chơi nghiêm ngặt, chống sửa điểm hoặc kiểm duyệt tài khoản ở quy mô lớn, nên bổ sung Cloud Functions/App Check và kiểm tra luật ở backend.
- Nên chạy thử Firestore Rules trong Rules Playground/Emulator trước khi mở công khai.

## Tài liệu chính thức

- Firebase Google sign-in: https://firebase.google.com/docs/auth/web/google-signin
- Firestore Security Rules: https://firebase.google.com/docs/firestore/security/get-started
- GitHub Pages: https://docs.github.com/en/pages
