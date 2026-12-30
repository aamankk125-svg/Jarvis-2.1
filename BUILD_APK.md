# JARVIS AI — Android APK Build & Installation Guide

- **App Name:** JARVIS AI
- **Package Name:** `com.aman.jarvis`
- **Version:** `1.0` (`versionCode = 1`)
- **Target SDK:** Android 16 (API 36), `minSdk = 26`, 64-bit (`arm64-v8a`, `x86_64`)
- **Target Device:** Nothing Phone 3a Lite & modern Android devices

> **Environment Note:** This workspace does not have Java/JDK, Gradle, or the Android SDK installed (and runs without root privileges), so the final `.apk` binary must be compiled on GitHub Actions, PWABuilder, or your computer using the complete Android project included in `/android/`.

## Method 1: One-Click Cloud APK via GitHub Actions (Recommended)

1. Push the downloaded source ZIP contents to a GitHub repository.
2. *(Optional for signed release)* Add repository secrets:
   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_STORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`
3. Open the **Actions** tab → **Build JARVIS AI Release APK** → **Run workflow**.
4. Download the compiled **`JARVIS-AI-release.apk`** artifact directly from the completed run.

## Method 2: Fastest Zero-Setup APK via PWABuilder

1. Open **https://www.pwabuilder.com**.
2. Paste your published HTTPS URL:
   `https://ais-pre-rfyvexftiws5ktejsxixy3-151689059987.asia-east1.run.app`
3. Select **Package for stores → Android → Generate Package**.
4. Download the `.zip` containing your signed `.apk`.

## Method 3: Build Locally with Android Studio or Gradle

1. Open the **`android/`** folder in **Android Studio** (or install JDK 17 + Android SDK Platform 36).
2. Copy `android/keystore.properties.example` to `android/keystore.properties` and point to your `.jks` keystore (never commit it).
3. Run:
   ```bash
   cd android
   gradle assembleRelease
   ```
4. Output APK: `android/app/build/outputs/apk/release/app-release.apk`.

## Installing on Your Nothing 3a Lite

1. Transfer **`JARVIS-AI-release.apk`** to your phone.
2. Tap the APK in your Files app.
3. If prompted, allow **Install unknown apps** for your Files app.
4. Tap **Install**, then **Open**.
5. Grant Microphone, Camera, Contacts, and Notification permissions when prompted (only requested when needed).

## Android Permissions Configured

- `INTERNET` & `ACCESS_NETWORK_STATE` — AI chat, Groq API, web research.
- `RECORD_AUDIO` — Voice commands and wake-phrase listening.
- `CAMERA` — User-initiated camera preview & visual analysis.
- `READ_CONTACTS` — Voice contact lookup & selection.
- `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `POST_NOTIFICATIONS` — Compliant persistent notification while background voice listening is active (Pause/Resume/Stop controls).
- **`CALL_PHONE` intentionally omitted** — JARVIS uses `Intent.ACTION_DIAL` so calls always require your confirmation on the dialer.

## Android Platform Restrictions (Honest Limitations)

- **Silent Calling / Auto-Sending Messages:** Prohibited by design and Android policy; JARVIS opens the dialer (`ACTION_DIAL`), WhatsApp, or SMS drafts so you confirm before sending.
- **Silent System Setting Changes:** Modifying Wi-Fi, Bluetooth, or GPS silently is restricted on modern Android; JARVIS opens the official Android Settings panels instead.
- **Always-On Screen-Off Wake Word:** Android restricts non-privileged background microphone capture from Doze mode; `JarvisVoiceService` runs reliably while active with a persistent foreground notification.
