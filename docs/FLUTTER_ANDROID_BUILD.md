# MAS Q TRADING — Flutter Employee Android Application Build & Release Guide

## 1. Prerequisites
- **Flutter SDK:** 3.24+ (Dart 3.4+)
- **Android Studio / SDK:** Android SDK Platform 35, Android Build-Tools 35.0.0, Android SDK Platform-Tools, Java 17
- **Project Directory:** `apps/mobile/flutter_app`

Verify local environment:
```bash
cd apps/mobile/flutter_app
flutter doctor
flutter pub get
```

---

## 2. Environment & Firebase Configuration
1. **API Base URL (`--dart-define`):**
   - Never hardcode production secrets inside Dart code. Pass the deployed HTTPS API base URL at build time:
     ```bash
     --dart-define=API_BASE_URL=https://api.masqtrading.in --dart-define=APP_ENV=production
     ```
   - For Android Emulator testing against a local backend on port 3000, use:
     ```bash
     --dart-define=API_BASE_URL=http://10.0.2.2:3000 --dart-define=APP_ENV=staging
     ```
   - Release builds enforce `usesCleartextTraffic="false"` in `AndroidManifest.xml`, so production servers must serve valid HTTPS.

2. **Firebase Cloud Messaging (Push Notifications):**
   - Download `google-services.json` for Android package `com.masqtrading.employee` from Firebase Console and place it at:
     `apps/mobile/flutter_app/android/app/google-services.json`

3. **Release Signing Keystore (Do NOT commit keys):**
   - Generate an upload keystore:
     ```bash
     keytool -genkey -v -keystore ~/masq-release-keystore.jks \
       -keyalg RSA -keysize 2048 -validity 10000 -alias masq-upload-key
     ```
   - Copy `android/key.properties.example` to `android/key.properties` and set `storePassword`, `keyPassword`, `keyAlias`, and `storeFile`.

---

## 3. Static Analysis & Automated Tests
```bash
cd apps/mobile/flutter_app
flutter analyze
flutter test
```

---

## 4. Build Android APK (Direct Distribution / Field Staff Sideload)
Split per ABI to minimize APK download size:
```bash
flutter build apk --release --split-per-abi \
  --dart-define=API_BASE_URL=https://api.masqtrading.in \
  --dart-define=APP_ENV=production
```
Outputs:
- `build/app/outputs/flutter-apk/app-arm64-v8a-release.apk`
- `build/app/outputs/flutter-apk/app-armeabi-v7a-release.apk`

---

## 5. Build Android App Bundle (AAB for Google Play Console / Managed Google Play)
```bash
flutter build appbundle --release \
  --dart-define=API_BASE_URL=https://api.masqtrading.in \
  --dart-define=APP_ENV=production
```
Output:
- `build/app/outputs/bundle/release/app-release.aab`
