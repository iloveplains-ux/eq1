import AppKit
import AVFoundation
import CoreMedia
import Foundation

enum MacRepeatMode: String, CaseIterable {
    case all = "All"
    case one = "One"
    case off = "Off"
}

struct MacTrack: Identifiable, Equatable {
    let id: UUID
    let url: URL
    let fileName: String
    var title: String
    var artist: String
    var album: String
    var trackNumber: Int
    var formatLabel: String
    var sampleRateHz: Double
    var bitDepth: Int
    var duration: Double
    var artwork: NSImage?

    var specLine: String {
        let khz = sampleRateHz >= 1000
            ? String(format: "%.1f kHz", sampleRateHz / 1000.0).replacingOccurrences(of: ".0 ", with: " ")
            : "\(Int(sampleRateHz)) Hz"
        if bitDepth > 0 {
            return "\(formatLabel) · \(bitDepth)-bit · \(khz)"
        }
        return "\(formatLabel) · \(khz)"
    }

    static func == (lhs: MacTrack, rhs: MacTrack) -> Bool {
        lhs.id == rhs.id
    }
}

enum MacMetadataLoader {
    static let supportedExtensions: Set<String> = [
        "flac", "alac", "m4a", "wav", "aiff", "aif", "mp3", "aac", "ogg", "opus", "caf"
    ]

    static func loadTrack(from url: URL) async -> MacTrack {
        let ext = url.pathExtension.uppercased()
        let formatLabel = ext.isEmpty ? "AUDIO" : ext
        let fallback = cleanFileName(url.deletingPathExtension().lastPathComponent)

        var track = MacTrack(
            id: UUID(),
            url: url,
            fileName: url.lastPathComponent,
            title: fallback.title,
            artist: fallback.artist,
            album: "Local Library",
            trackNumber: fallback.trackNumber,
            formatLabel: formatLabel,
            sampleRateHz: 44100,
            bitDepth: 0,
            duration: 0,
            artwork: nil
        )

        // Read audio file properties (duration, sample rate) cleanly via AVAudioFile
        if let af = try? AVAudioFile(forReading: url) {
            let sr = af.fileFormat.sampleRate
            if sr > 0 {
                track.sampleRateHz = sr
                track.duration = Double(af.length) / sr
            }
            if let depth = af.fileFormat.settings[AVLinearPCMBitDepthKey] as? Int {
                track.bitDepth = depth
            }
        }

        // Fast native FLAC parser for Vorbis comments + embedded PICTURE block + exact STREAMINFO bit depth
        if url.pathExtension.lowercased() == "flac", let flacMeta = parseFlacHeader(url: url) {
            if let t = flacMeta.title, !t.isEmpty { track.title = t }
            if let a = flacMeta.artist, !a.isEmpty { track.artist = a }
            if let al = flacMeta.album, !al.isEmpty { track.album = al }
            if let tn = flacMeta.trackNumber, tn > 0 { track.trackNumber = tn }
            if let sr = flacMeta.sampleRate, sr > 0 { track.sampleRateHz = Double(sr) }
            if let bd = flacMeta.bitDepth, bd > 0 { track.bitDepth = bd }
            if let img = flacMeta.artwork { track.artwork = img }
        }

        // Standard AVURLAsset metadata extraction (handles MP3 ID3, M4A/ALAC, AIFF, WAV INFO)
        let asset = AVURLAsset(url: url)
        if track.duration <= 0, let dur = try? await asset.load(.duration) {
            let secs = CMTimeGetSeconds(dur)
            if secs.isFinite && secs > 0 {
                track.duration = secs
            }
        }

        if let items = try? await asset.load(.commonMetadata) {
            for item in items {
                guard let id = item.identifier else { continue }
                switch id {
                case .commonIdentifierTitle:
                    if let str = try? await item.load(.stringValue), !str.isEmpty {
                        track.title = str
                    }
                case .commonIdentifierArtist:
                    if let str = try? await item.load(.stringValue), !str.isEmpty {
                        track.artist = str
                    }
                case .commonIdentifierAlbumName:
                    if let str = try? await item.load(.stringValue), !str.isEmpty {
                        track.album = str
                    }
                case .commonIdentifierArtwork:
                    if track.artwork == nil,
                       let data = try? await item.load(.dataValue),
                       let img = NSImage(data: data) {
                        track.artwork = img
                    }
                default:
                    break
                }
            }
        }

        if track.trackNumber == 0, let allMeta = try? await asset.load(.metadata) {
            for item in allMeta {
                let rawKey = item.commonKey?.rawValue.lowercased() ?? (item.identifier?.rawValue.lowercased() ?? "")
                if rawKey.contains("trck") || rawKey.contains("tracknumber") || rawKey.contains("trkn") {
                    if let str = try? await item.load(.stringValue), let parsed = parseLeadingInt(str) {
                        track.trackNumber = parsed
                        break
                    } else if let num = try? await item.load(.numberValue) {
                        let v = num.intValue
                        if v > 0 {
                            track.trackNumber = v
                            break
                        }
                    }
                }
            }
        }

        return track
    }

    private static func parseLeadingInt(_ raw: String) -> Int? {
        let digits = raw.prefix { $0.isNumber }
        guard !digits.isEmpty, let val = Int(digits), val > 0 else { return nil }
        return val
    }

    private static func cleanFileName(_ base: String) -> (title: String, artist: String, trackNumber: Int) {
        var remaining = base.trimmingCharacters(in: .whitespacesAndNewlines)
        var trackNum = 0

        // Detect leading track numbers like "01 - Title" or "02. Title"
        let prefixDigits = remaining.prefix { $0.isNumber }
        if !prefixDigits.isEmpty && prefixDigits.count <= 3 {
            let afterDigits = remaining.dropFirst(prefixDigits.count)
            if let first = afterDigits.first, first == "." || first == "-" || first == " " {
                if let n = Int(prefixDigits), n > 0 {
                    trackNum = n
                }
                let stripped = afterDigits.drop { $0 == "." || $0 == "-" || $0 == " " }
                if !stripped.isEmpty {
                    remaining = String(stripped)
                }
            }
        }

        let parts = remaining.components(separatedBy: " - ")
        if parts.count >= 2 {
            let artist = parts[0].trimmingCharacters(in: .whitespacesAndNewlines)
            let title = parts.dropFirst().joined(separator: " - ").trimmingCharacters(in: .whitespacesAndNewlines)
            if !artist.isEmpty && !title.isEmpty {
                return (title, artist, trackNum)
            }
        }
        return (remaining.isEmpty ? "Unknown Track" : remaining, "Local Library", trackNum)
    }

    private struct FlacHeaderMeta {
        var title: String?
        var artist: String?
        var album: String?
        var trackNumber: Int?
        var sampleRate: Int?
        var bitDepth: Int?
        var artwork: NSImage?
    }

    private static func parseFlacHeader(url: URL) -> FlacHeaderMeta? {
        guard let handle = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? handle.close() }

        guard let headerData = try? handle.read(upToCount: 2 * 1024 * 1024),
              headerData.count >= 8 else { return nil }

        let bytes = [UInt8](headerData)
        // Check "fLaC"
        guard bytes[0] == 0x66, bytes[1] == 0x4C, bytes[2] == 0x61, bytes[3] == 0x43 else {
            return nil
        }

        var meta = FlacHeaderMeta()
        var pos = 4

        while pos + 4 <= bytes.count {
            let b0 = bytes[pos]
            let isLast = (b0 & 0x80) != 0
            let blockType = b0 & 0x7F
            let blockLen = (Int(bytes[pos + 1]) << 16) | (Int(bytes[pos + 2]) << 8) | Int(bytes[pos + 3])
            pos += 4

            guard blockLen >= 0, pos + blockLen <= bytes.count else { break }

            if blockType == 0 && blockLen >= 18 {
                // STREAMINFO: bytes 10..13 contain 20-bit sampleRate, 3-bit channels-1, 5-bit bps-1
                let b10 = UInt32(bytes[pos + 10])
                let b11 = UInt32(bytes[pos + 11])
                let b12 = UInt32(bytes[pos + 12])
                let b13 = UInt32(bytes[pos + 13])
                let sr = Int((b10 << 12) | (b11 << 4) | (b12 >> 4))
                let bps = Int(((b12 & 0x01) << 4) | (b13 >> 4)) + 1
                meta.sampleRate = sr
                meta.bitDepth = bps
            } else if blockType == 4 {
                parseVorbisComments(bytes: bytes, start: pos, length: blockLen, into: &meta)
            } else if blockType == 6 && meta.artwork == nil {
                meta.artwork = parseFlacPicture(bytes: bytes, start: pos, length: blockLen)
            }

            pos += blockLen
            if isLast { break }
        }

        return meta
    }

    private static func readUInt32LE(_ bytes: [UInt8], at idx: Int) -> Int {
        Int(bytes[idx]) | (Int(bytes[idx + 1]) << 8) | (Int(bytes[idx + 2]) << 16) | (Int(bytes[idx + 3]) << 24)
    }

    private static func readUInt32BE(_ bytes: [UInt8], at idx: Int) -> Int {
        (Int(bytes[idx]) << 24) | (Int(bytes[idx + 1]) << 16) | (Int(bytes[idx + 2]) << 8) | Int(bytes[idx + 3])
    }

    private static func parseVorbisComments(bytes: [UInt8], start: Int, length: Int, into meta: inout FlacHeaderMeta) {
        let end = start + length
        var p = start
        guard p + 4 <= end else { return }
        let vendorLen = readUInt32LE(bytes, at: p)
        p += 4
        guard vendorLen >= 0, p + vendorLen + 4 <= end else { return }
        p += vendorLen
        let count = readUInt32LE(bytes, at: p)
        p += 4

        for _ in 0..<min(count, 256) {
            guard p + 4 <= end else { break }
            let len = readUInt32LE(bytes, at: p)
            p += 4
            guard len >= 0, p + len <= end else { break }
            if let entry = String(bytes: bytes[p..<(p + len)], encoding: .utf8),
               let eqIdx = entry.firstIndex(of: "=") {
                let key = entry[..<eqIdx].uppercased()
                let val = String(entry[entry.index(after: eqIdx)...]).trimmingCharacters(in: .whitespacesAndNewlines)
                if !val.isEmpty {
                    if key == "TITLE" && meta.title == nil { meta.title = val }
                    else if key == "ARTIST" && meta.artist == nil { meta.artist = val }
                    else if key == "ALBUM" && meta.album == nil { meta.album = val }
                    else if (key == "TRACKNUMBER" || key == "TRACK") && meta.trackNumber == nil {
                        meta.trackNumber = parseLeadingInt(val)
                    }
                }
            }
            p += len
        }
    }

    private static func parseFlacPicture(bytes: [UInt8], start: Int, length: Int) -> NSImage? {
        let end = start + length
        var p = start
        guard p + 8 <= end else { return nil }
        p += 4 // picture type
        let mimeLen = readUInt32BE(bytes, at: p)
        p += 4
        guard mimeLen >= 0, p + mimeLen + 4 <= end else { return nil }
        p += mimeLen
        let descLen = readUInt32BE(bytes, at: p)
        p += 4
        guard descLen >= 0, p + descLen + 20 <= end else { return nil }
        p += descLen
        p += 16 // width, height, depth, indexed colors
        let dataLen = readUInt32BE(bytes, at: p)
        p += 4
        guard dataLen > 16, p + dataLen <= end else { return nil }
        return NSImage(data: Data(bytes[p..<(p + dataLen)]))
    }
}
