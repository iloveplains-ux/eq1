import SwiftUI

struct WadaPalette: Identifiable, Equatable {
    let id: String
    let name: String
    let shortName: String
    let code: String
    let isDark: Bool
    let bg: Color
    let surface: Color
    let surfaceAlt: Color
    let border: Color
    let text: Color
    let textMuted: Color
    let primary: Color
    let accent: Color

    static let all: [WadaPalette] = [
        WadaPalette(
            id: "wada-indigo-vermilion",
            name: "Indigo · Mist · Vermilion",
            shortName: "Wada 142",
            code: "No. 142",
            isDark: true,
            bg: Color(hex: 0x111827),
            surface: Color(hex: 0x182235),
            surfaceAlt: Color(hex: 0x0E1421),
            border: Color(hex: 0x2A3854),
            text: Color(hex: 0xF3F1EC),
            textMuted: Color(hex: 0x99A8C2),
            primary: Color(hex: 0x7FA3D1),
            accent: Color(hex: 0xE84A27)
        ),
        WadaPalette(
            id: "wada-sumi-citron",
            name: "Sumi · Sand · Citron",
            shortName: "Wada 089",
            code: "No. 089",
            isDark: true,
            bg: Color(hex: 0x161513),
            surface: Color(hex: 0x201E1B),
            surfaceAlt: Color(hex: 0x11100E),
            border: Color(hex: 0x34302A),
            text: Color(hex: 0xF2EDE4),
            textMuted: Color(hex: 0xA89F91),
            primary: Color(hex: 0xC9B18A),
            accent: Color(hex: 0xD4E128)
        ),
        WadaPalette(
            id: "wada-plum-coral",
            name: "Aubergine · Celadon · Coral",
            shortName: "Wada 318",
            code: "No. 318",
            isDark: true,
            bg: Color(hex: 0x1A131E),
            surface: Color(hex: 0x241B29),
            surfaceAlt: Color(hex: 0x140E17),
            border: Color(hex: 0x392B42),
            text: Color(hex: 0xF4EFF6),
            textMuted: Color(hex: 0xB3A3BC),
            primary: Color(hex: 0x76B5A4),
            accent: Color(hex: 0xF25C66)
        ),
        WadaPalette(
            id: "wada-cedar-ochre",
            name: "Cedar · Jade · Ochre",
            shortName: "Wada 264",
            code: "No. 264",
            isDark: true,
            bg: Color(hex: 0x0F1A17),
            surface: Color(hex: 0x152521),
            surfaceAlt: Color(hex: 0x0A1310),
            border: Color(hex: 0x253D36),
            text: Color(hex: 0xEFF3F0),
            textMuted: Color(hex: 0x92ABA3),
            primary: Color(hex: 0x6EB59E),
            accent: Color(hex: 0xE89B3C)
        ),
        WadaPalette(
            id: "wada-obsidian-tangerine",
            name: "Obsidian · Iris · Tangerine",
            shortName: "Wada 112",
            code: "No. 112",
            isDark: true,
            bg: Color(hex: 0x121118),
            surface: Color(hex: 0x1A1824),
            surfaceAlt: Color(hex: 0x0D0C12),
            border: Color(hex: 0x2F2C40),
            text: Color(hex: 0xF2EFF7),
            textMuted: Color(hex: 0xA49EB8),
            primary: Color(hex: 0x9A94D4),
            accent: Color(hex: 0xF26D3D)
        ),
        WadaPalette(
            id: "wada-iron-chartreuse",
            name: "Iron · Rose Ash · Chartreuse",
            shortName: "Wada 054",
            code: "No. 054",
            isDark: true,
            bg: Color(hex: 0x141517),
            surface: Color(hex: 0x1D1F22),
            surfaceAlt: Color(hex: 0x0F1012),
            border: Color(hex: 0x31343A),
            text: Color(hex: 0xF2F0EE),
            textMuted: Color(hex: 0xA3A09E),
            primary: Color(hex: 0xD1949B),
            accent: Color(hex: 0xBFE038)
        ),
        WadaPalette(
            id: "wada-espresso-scarlet",
            name: "Espresso · Glaze · Scarlet",
            shortName: "Wada 339",
            code: "No. 339",
            isDark: true,
            bg: Color(hex: 0x171210),
            surface: Color(hex: 0x221B18),
            surfaceAlt: Color(hex: 0x110D0B),
            border: Color(hex: 0x3A2E29),
            text: Color(hex: 0xF5EFEA),
            textMuted: Color(hex: 0xB3A39A),
            primary: Color(hex: 0x8BB4C7),
            accent: Color(hex: 0xE0483B)
        ),
        WadaPalette(
            id: "wada-abyssal-amber",
            name: "Abyssal · Seafoam · Amber",
            shortName: "Wada 195",
            code: "No. 195",
            isDark: true,
            bg: Color(hex: 0x0D151B),
            surface: Color(hex: 0x131F28),
            surfaceAlt: Color(hex: 0x091015),
            border: Color(hex: 0x233745),
            text: Color(hex: 0xECF2F5),
            textMuted: Color(hex: 0x8CA5B5),
            primary: Color(hex: 0x68C2BA),
            accent: Color(hex: 0xF5B731)
        ),
        WadaPalette(
            id: "wada-lacquer-magenta",
            name: "Lacquer · Pewter · Peony",
            shortName: "Wada 281",
            code: "No. 281",
            isDark: true,
            bg: Color(hex: 0x141115),
            surface: Color(hex: 0x1E1920),
            surfaceAlt: Color(hex: 0x0E0C0F),
            border: Color(hex: 0x352D38),
            text: Color(hex: 0xF3EEF4),
            textMuted: Color(hex: 0xA89CAD),
            primary: Color(hex: 0xA6B1BA),
            accent: Color(hex: 0xE84C8A)
        ),
        WadaPalette(
            id: "wada-washi-persimmon",
            name: "Washi · Pine · Persimmon",
            shortName: "Wada 203",
            code: "No. 203",
            isDark: false,
            bg: Color(hex: 0xF2ECE0),
            surface: Color(hex: 0xFAF6EE),
            surfaceAlt: Color(hex: 0xE7DFCF),
            border: Color(hex: 0xD1C7B4),
            text: Color(hex: 0x1B221E),
            textMuted: Color(hex: 0x5B635E),
            primary: Color(hex: 0x264E41),
            accent: Color(hex: 0xDE4B26)
        ),
        WadaPalette(
            id: "wada-cream-marigold",
            name: "Cream · Cobalt · Marigold",
            shortName: "Wada 176",
            code: "No. 176",
            isDark: false,
            bg: Color(hex: 0xF4F0E6),
            surface: Color(hex: 0xFCF9F2),
            surfaceAlt: Color(hex: 0xE8E2D4),
            border: Color(hex: 0xD0C8B8),
            text: Color(hex: 0x162033),
            textMuted: Color(hex: 0x58647A),
            primary: Color(hex: 0x1E4688),
            accent: Color(hex: 0xE58E0D)
        )
    ]
}

extension Color {
    init(hex: UInt32) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: 1.0)
    }
}

enum EqBandFilterKind: String, Codable, CaseIterable {
    case lowShelf
    case peaking
    case highShelf
}

struct MacEqBand: Identifiable, Codable, Equatable {
    let id: Int
    var frequency: Double
    var defaultFrequency: Double
    var label: String
    var kind: EqBandFilterKind
    var q: Double
    var gain: Double

    static let default20: [MacEqBand] = [
        MacEqBand(id: 0, frequency: 25, defaultFrequency: 25, label: "25", kind: .lowShelf, q: 0.71, gain: 0),
        MacEqBand(id: 1, frequency: 32, defaultFrequency: 32, label: "32", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 2, frequency: 45, defaultFrequency: 45, label: "45", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 3, frequency: 63, defaultFrequency: 63, label: "63", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 4, frequency: 90, defaultFrequency: 90, label: "90", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 5, frequency: 125, defaultFrequency: 125, label: "125", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 6, frequency: 180, defaultFrequency: 180, label: "180", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 7, frequency: 250, defaultFrequency: 250, label: "250", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 8, frequency: 355, defaultFrequency: 355, label: "355", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 9, frequency: 500, defaultFrequency: 500, label: "500", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 10, frequency: 710, defaultFrequency: 710, label: "710", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 11, frequency: 1000, defaultFrequency: 1000, label: "1k", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 12, frequency: 1400, defaultFrequency: 1400, label: "1.4k", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 13, frequency: 2000, defaultFrequency: 2000, label: "2k", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 14, frequency: 2800, defaultFrequency: 2800, label: "2.8k", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 15, frequency: 4000, defaultFrequency: 4000, label: "4k", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 16, frequency: 5600, defaultFrequency: 5600, label: "5.6k", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 17, frequency: 8000, defaultFrequency: 8000, label: "8k", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 18, frequency: 12000, defaultFrequency: 12000, label: "12k", kind: .peaking, q: 1.6, gain: 0),
        MacEqBand(id: 19, frequency: 16000, defaultFrequency: 16000, label: "16k", kind: .highShelf, q: 0.71, gain: 0)
    ]
}

struct MacEqPreset: Identifiable, Codable, Equatable {
    let id: String
    let name: String
    let isCustom: Bool
    let gains: [Double]
    let preamp: Double

    static let factory: [MacEqPreset] = [
        MacEqPreset(
            id: "flat",
            name: "Flat Reference",
            isCustom: false,
            gains: Array(repeating: 0.0, count: 20),
            preamp: 0.0
        ),
        MacEqPreset(
            id: "moondrop-chu2-bass",
            name: "Moondrop Chu II (Bass+)",
            isCustom: false,
            gains: [5.0, 4.5, 3.0, 1.0, -1.5, -2.5, -2.0, -1.0, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 2.0, 1.0, -1.0, 0.0, 1.0, 1.5],
            preamp: -5.5
        ),
        MacEqPreset(
            id: "harman-oe",
            name: "Harman Target OE",
            isCustom: false,
            gains: [3.5, 4.0, 4.5, 3.5, 2.0, 0.5, -0.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.5, 3.0, 2.0, 0.5, -0.5, -1.0, -1.5],
            preamp: -4.5
        ),
        MacEqPreset(
            id: "harman-ie",
            name: "Harman IEM 2019",
            isCustom: false,
            gains: [4.5, 5.0, 4.5, 3.0, 1.5, 0.0, -1.0, -1.5, -0.5, 0.0, 0.5, 1.0, 2.0, 3.5, 4.0, 2.5, 0.0, -1.5, -1.0, 0.5],
            preamp: -5.0
        ),
        MacEqPreset(
            id: "diffuse-field",
            name: "Diffuse Field",
            isCustom: false,
            gains: [0.5, 0.5, 0.0, -0.5, -1.0, -1.5, -1.5, -1.0, -0.5, 0.0, 0.5, 1.5, 2.5, 3.5, 3.0, 2.0, 1.0, 0.5, 1.0, 0.5],
            preamp: -3.5
        ),
        MacEqPreset(
            id: "sub-extension",
            name: "Sub-Bass Precision",
            isCustom: false,
            gains: [5.5, 5.0, 4.0, 2.5, 1.0, -0.5, -1.0, -1.0, -0.5, 0.0, 0.0, 0.5, 1.0, 1.5, 1.5, 1.0, 0.5, 1.0, 1.5, 1.0],
            preamp: -4.5
        ),
        MacEqPreset(
            id: "vocal-acoustic",
            name: "Vocal & Acoustic",
            isCustom: false,
            gains: [-1.5, -1.5, -1.0, -0.5, 0.0, 0.5, 0.5, -1.0, -1.5, 0.0, 1.0, 2.0, 3.0, 3.5, 3.0, 2.0, 1.0, 1.5, 2.0, 1.0],
            preamp: -3.0
        ),
        MacEqPreset(
            id: "air-microdetail",
            name: "Air & Micro-Detail",
            isCustom: false,
            gains: [0.0, 0.0, 0.0, 0.0, -0.5, -0.5, -0.5, 0.0, 0.0, 0.0, 0.5, 0.5, 1.0, 1.5, 1.5, 1.0, -1.5, 2.0, 4.0, 4.5],
            preamp: -3.5
        ),
        MacEqPreset(
            id: "fletcher-munson",
            name: "Low-Volume Loudness",
            isCustom: false,
            gains: [4.5, 4.0, 3.5, 2.5, 1.5, 0.5, 0.0, -0.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 2.0, 1.5, 2.5, 2.0],
            preamp: -3.5
        )
    ]
}
