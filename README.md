# AetherEQ — Mobile & Bluetooth Equalizer

AetherEQ includes two synced targets in one repository:

1. **Web App & Android PWA (`src/`)**: Runs directly in the browser preview and installs onto Android or iOS home screens. Features a 20-band parametric/graphic Web Audio API equalizer (`BiquadFilterNode`, 25Hz–16kHz with per-band Q, center frequency, and 0.1 dB fine gain), A/B blind compare, 4096-point FFT spectrum analyzer, binaural headphone crossfeed, subsonic HPF, Harman/Diffuse Field target presets, local audio file playback, and per-device Bluetooth EQ profiles.
2. **Native Android App (`android/`)**: Kotlin + Jetpack Compose app using Android `DynamicsProcessing` (API 28+, 20 Pre-EQ bands) and a foreground `BluetoothA2dp` service for **system-wide** equalization across Spotify, YouTube, and other media apps.

## Building the Android APK via GitHub

1. Push this repository to GitHub.
2. Open the **Actions** tab and run **Build Android APK** (or push any change under `android/`).
3. Download the `AetherEQ-debug-apk` artifact and install `app-debug.apk` on your Android phone.
