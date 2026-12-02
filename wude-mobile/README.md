# Wude Android App (Capacitor)

This folder packages the Wude web frontend (`../wude-backend/public`) into an Android Studio project to produce a signed `.aab` for Google Play.

## Prerequisites
- **Android Studio** (includes Android SDK & JDK)
- A live HTTPS backend (deploy `../wude-backend` to Render with Cloudinary configured)

## 1. Point the App to Your Live HTTPS Backend
Edit `../wude-backend/public/config.js` and set your live backend URL:
```js
window.WUDE_API_ORIGIN = 'https://your-wude-backend.onrender.com';
```

## 2. Sync Web Assets into Android
```powershell
cd D:\Wude\wude-mobile
npm run cap:sync
```

## 3. Build the Release `.aab` in Android Studio
1. Open the Android project:
   ```powershell
   npm run cap:open
   ```
   *(Or open `D:\Wude\wude-mobile\android` directly in Android Studio.)*
2. Wait for Gradle sync to finish.
3. Click **Build -> Generate Signed Bundle / APK -> Android App Bundle**.
4. Create (and safely back up!) a keystore file, choose `release`, and build `app-release.aab`.
5. Upload `app-release.aab` to **Google Play Console**.
