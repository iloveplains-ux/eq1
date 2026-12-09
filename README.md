# AetherEQ — Mobile, Desktop & Bluetooth Equalizer

AetherEQ includes three synced targets in one repository:

1. **Web App & iOS/Android PWA (`src/`)**: Runs directly in the browser preview and installs onto Android or iOS home screens. Features a 20-band parametric/graphic Web Audio API equalizer (`BiquadFilterNode`, 25Hz–16kHz with per-band Q, center frequency, and 0.1 dB fine gain), A/B blind compare, 4096-point FFT spectrum analyzer, binaural headphone crossfeed, subsonic HPF, Harman/Diffuse Field/Moondrop Chu II presets, local audio file playback, and 11 Sanzo Wada 3-color palettes.
2. **Native Android App (`android/`)**: Kotlin + Jetpack Compose app using Android `DynamicsProcessing` (API 28+, 20 Pre-EQ bands), per-app audio session hooking, live FFT spectrum visualizer, and a foreground `BluetoothA2dp` service for **system-wide** equalization across Spotify, YouTube, and other media apps.
3. **Native macOS App (`macos/`)**: SwiftUI + CoreAudio/AVAudioEngine universal Mac app (`AVAudioUnitEQ` 20 bands, `Accelerate` vDSP live FFT spectrum, CoreAudio device routing for BlackHole 2ch → Bluetooth headphones/speakers, local file playback, and Menu Bar quick controls).

## Downloading Prebuilt Apps from GitHub Releases

1. Sync or push this repository to GitHub.
2. Wait ~2–3 minutes for **Build Android APK** and **Build macOS App** in the **Actions** tab to finish.
3. Open **Releases** in your repository to download **`AetherEQ.apk`** (Android) or **`AetherEQ-macOS.zip`** (Mac).
