// Firebase web config — thông tin cấu hình web không phải mật khẩu.
// Lấy trong Firebase Console > Project settings > Your apps > SDK setup.
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// UID của CHỦ WEBSITE, không phải email.
// Đăng nhập Google lần đầu, lấy UID trong Firebase Console > Authentication > Users.
// Điền cùng UID vào ownerUid trong firestore.rules rồi publish rules.
export const OWNER_UID = "REPLACE_WITH_OWNER_UID";
