// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "AetherEQ",
    platforms: [
        .macOS(.v13)
    ],
    products: [
        .executable(name: "AetherEQ", targets: ["AetherEQ"])
    ],
    targets: [
        .executableTarget(
            name: "AetherEQ",
            path: "Sources/AetherEQ",
            linkerSettings: [
                .linkedFramework("AVFoundation"),
                .linkedFramework("CoreAudio"),
                .linkedFramework("CoreMedia"),
                .linkedFramework("AudioToolbox"),
                .linkedFramework("Accelerate"),
                .linkedFramework("AppKit"),
                .linkedFramework("MediaPlayer")
            ]
        )
    ]
)
