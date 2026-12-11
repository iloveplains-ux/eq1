import AppKit
import SwiftUI
import UniformTypeIdentifiers

struct MacPlayerPanel: View {
    @ObservedObject var engine: MacEqEngine
    let palette: WadaPalette
    let onAddFiles: () -> Void

    @State private var isDropTargeted = false
    @State private var isScrubbing = false
    @State private var scrubTime: Double = 0

    private var track: MacTrack? { engine.currentTrack }

    var body: some View {
        VStack(spacing: 12) {
            panelHeader

            if let track {
                nowPlayingSection(track)
            } else {
                emptyDropZone
            }

            if !engine.queue.isEmpty {
                queueList
            }
        }
        .padding(14)
        .background(palette.surface)
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(isDropTargeted ? palette.accent : palette.border, lineWidth: isDropTargeted ? 2 : 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .onDrop(of: [UTType.fileURL], isTargeted: $isDropTargeted) { providers in
            handleDrop(providers: providers)
        }
    }

    private var panelHeader: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Lossless Player")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundColor(palette.text)
                if engine.queue.isEmpty {
                    Text("FLAC · ALAC · WAV · AIFF · MP3")
                        .font(.system(size: 10.5, design: .monospaced))
                        .foregroundColor(palette.textMuted)
                } else {
                    Text("Track \(max(1, engine.currentTrackIndex + 1)) of \(engine.queue.count)")
                        .font(.system(size: 10.5, design: .monospaced))
                        .foregroundColor(palette.accent)
                }
            }

            Spacer()

            Button(action: onAddFiles) {
                HStack(spacing: 4) {
                    Image(systemName: "plus")
                        .font(.system(size: 10.5, weight: .bold))
                    Text("Add")
                        .font(.system(size: 11, weight: .semibold))
                }
                .padding(.horizontal, 9)
                .padding(.vertical, 5)
                .background(palette.primary)
                .foregroundColor(palette.bg)
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)

            if !engine.queue.isEmpty {
                Button {
                    engine.clearQueue()
                } label: {
                    Image(systemName: "trash")
                        .font(.system(size: 11))
                        .padding(6)
                        .background(palette.surfaceAlt)
                        .foregroundColor(palette.textMuted)
                        .overlay(RoundedRectangle(cornerRadius: 8).stroke(palette.border, lineWidth: 1))
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)
                .help("Clear Queue")
            }
        }
    }

    private func nowPlayingSection(_ track: MacTrack) -> some View {
        VStack(spacing: 10) {
            ZStack {
                if let artwork = track.artwork {
                    Image(nsImage: artwork)
                        .resizable()
                        .aspectRatio(contentMode: .fill)
                        .frame(width: 144, height: 144)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 14, style: .continuous)
                                .stroke(palette.border, lineWidth: 1)
                        )
                } else {
                    vinylPlaceholder(isPlaying: engine.isPlaying && engine.sourceMode == .localFile)
                        .frame(width: 144, height: 144)
                }
            }

            // High-res format badge
            Text(track.specLine)
                .font(.system(size: 10, weight: .semibold, design: .monospaced))
                .foregroundColor(palette.primary)
                .padding(.horizontal, 9)
                .padding(.vertical, 3)
                .background(palette.surfaceAlt)
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(palette.border, lineWidth: 1))
                .clipShape(RoundedRectangle(cornerRadius: 6))

            // Track Metadata
            VStack(spacing: 3) {
                Text(track.title)
                    .font(.system(size: 14, weight: .bold))
                    .foregroundColor(palette.text)
                    .lineLimit(1)
                    .truncationMode(.tail)

                Text("\(track.artist) · \(track.album)")
                    .font(.system(size: 11.5))
                    .foregroundColor(palette.textMuted)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
            .frame(maxWidth: .infinity)

            // Scrubber
            VStack(spacing: 2) {
                let totalDur = max(1.0, engine.duration)
                Slider(
                    value: Binding(
                        get: { isScrubbing ? scrubTime : min(totalDur, engine.currentTime) },
                        set: { scrubTime = $0 }
                    ),
                    in: 0...totalDur,
                    onEditingChanged: { editing in
                        isScrubbing = editing
                        if !editing {
                            engine.seek(to: scrubTime)
                        }
                    }
                )
                .tint(palette.primary)

                HStack {
                    Text(formatDuration(isScrubbing ? scrubTime : engine.currentTime))
                    Spacer()
                    Text(formatDuration(engine.duration))
                }
                .font(.system(size: 10, weight: .medium, design: .monospaced))
                .foregroundColor(palette.textMuted)
            }

            // 5-button Retro Transport Bar
            HStack(spacing: 14) {
                Button {
                    engine.toggleShuffle()
                } label: {
                    Image(systemName: "shuffle")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundColor(engine.shuffle ? palette.accent : palette.textMuted)
                        .frame(width: 28, height: 28)
                }
                .buttonStyle(.plain)
                .help("Shuffle")

                Button {
                    engine.prevTrack()
                } label: {
                    Image(systemName: "backward.end.fill")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundColor(palette.text)
                        .frame(width: 30, height: 30)
                }
                .buttonStyle(.plain)
                .help("Previous Track")

                let localPlaying = engine.isPlaying && engine.sourceMode == .localFile
                Button {
                    if engine.sourceMode != .localFile {
                        engine.playTrackAt(max(0, engine.currentTrackIndex))
                    } else {
                        engine.togglePlayPause()
                    }
                } label: {
                    Image(systemName: localPlaying ? "pause.fill" : "play.fill")
                        .font(.system(size: 17, weight: .bold))
                        .foregroundColor(palette.bg)
                        .frame(width: 44, height: 44)
                        .background(localPlaying ? palette.accent : palette.primary)
                        .clipShape(RoundedRectangle(cornerRadius: localPlaying ? 13 : 22, style: .continuous))
                        .animation(.spring(response: 0.28, dampingFraction: 0.72), value: localPlaying)
                }
                .buttonStyle(.plain)
                .help(localPlaying ? "Pause" : "Play")

                Button {
                    engine.nextTrack()
                } label: {
                    Image(systemName: "forward.end.fill")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundColor(palette.text)
                        .frame(width: 30, height: 30)
                }
                .buttonStyle(.plain)
                .help("Next Track")

                Button {
                    engine.cycleRepeat()
                } label: {
                    Image(systemName: engine.repeatMode == .one ? "repeat.1" : "repeat")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundColor(engine.repeatMode == .off ? palette.textMuted : palette.accent)
                        .frame(width: 28, height: 28)
                }
                .buttonStyle(.plain)
                .help("Repeat: \(engine.repeatMode.rawValue)")
            }
        }
        .padding(12)
        .background(palette.surfaceAlt)
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(palette.border, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private var emptyDropZone: some View {
        VStack(spacing: 10) {
            Image(systemName: "opticaldisc")
                .font(.system(size: 32, weight: .light))
                .foregroundColor(isDropTargeted ? palette.accent : palette.primary)

            Text("Drop FLAC, ALAC, WAV or MP3 files")
                .font(.system(size: 12.5, weight: .semibold))
                .foregroundColor(palette.text)
                .multilineTextAlignment(.center)

            Text("Plays directly through the 20-Band CoreAudio EQ — no BlackHole setup needed")
                .font(.system(size: 11))
                .foregroundColor(palette.textMuted)
                .multilineTextAlignment(.center)

            Button(action: onAddFiles) {
                Text("Choose Audio Files…")
                    .font(.system(size: 11.5, weight: .semibold))
                    .padding(.horizontal, 12)
                    .padding(.vertical, 7)
                    .background(palette.primary)
                    .foregroundColor(palette.bg)
                    .clipShape(RoundedRectangle(cornerRadius: 9))
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
        .padding(.horizontal, 14)
        .background(palette.surfaceAlt)
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .strokeBorder(
                    isDropTargeted ? palette.accent : palette.border,
                    style: StrokeStyle(lineWidth: 1.2, dash: [5, 4])
                )
        )
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private var queueList: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Up Next")
                .font(.system(size: 10.5, weight: .semibold, design: .monospaced))
                .foregroundColor(palette.textMuted)
                .padding(.horizontal, 2)

            ScrollView(.vertical, showsIndicators: true) {
                LazyVStack(spacing: 5) {
                    ForEach(Array(engine.queue.enumerated()), id: \.element.id) { idx, item in
                        let isCurrent = idx == engine.currentTrackIndex
                        HStack(spacing: 8) {
                            Group {
                                if let art = item.artwork {
                                    Image(nsImage: art)
                                        .resizable()
                                        .aspectRatio(contentMode: .fill)
                                } else {
                                    ZStack {
                                        palette.surface
                                        Image(systemName: "music.note")
                                            .font(.system(size: 11))
                                            .foregroundColor(isCurrent ? palette.accent : palette.textMuted)
                                    }
                                }
                            }
                            .frame(width: 30, height: 30)
                            .clipShape(RoundedRectangle(cornerRadius: 6))

                            VStack(alignment: .leading, spacing: 1.5) {
                                Text(item.title)
                                    .font(.system(size: 11.5, weight: isCurrent ? .bold : .medium))
                                    .foregroundColor(isCurrent ? palette.accent : palette.text)
                                    .lineLimit(1)
                                Text("\(item.artist) · \(item.formatLabel)")
                                    .font(.system(size: 10, design: .monospaced))
                                    .foregroundColor(palette.textMuted)
                                    .lineLimit(1)
                            }

                            Spacer(minLength: 4)

                            Text(formatDuration(item.duration))
                                .font(.system(size: 10, design: .monospaced))
                                .foregroundColor(palette.textMuted)

                            Button {
                                engine.removeTrack(id: item.id)
                            } label: {
                                Image(systemName: "xmark")
                                    .font(.system(size: 9.5, weight: .bold))
                                    .foregroundColor(palette.textMuted)
                                    .padding(4)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 8)
                        .padding(.vertical, 6)
                        .background(isCurrent ? palette.surfaceAlt : Color.clear)
                        .overlay(
                            RoundedRectangle(cornerRadius: 9, style: .continuous)
                                .stroke(isCurrent ? palette.accent.opacity(0.65) : palette.border.opacity(0.45), lineWidth: 1)
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                        .contentShape(Rectangle())
                        .onTapGesture {
                            engine.playTrackAt(idx)
                        }
                    }
                }
            }
            .frame(minHeight: 110, maxHeight: 260)
        }
    }

    private func vinylPlaceholder(isPlaying: Bool) -> some View {
        ZStack {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(palette.surface)
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(palette.border, lineWidth: 1)
                )

            Circle()
                .fill(palette.bg)
                .frame(width: 112, height: 112)
                .overlay(Circle().stroke(palette.border, lineWidth: 1.5))

            Circle()
                .stroke(palette.textMuted.opacity(0.22), lineWidth: 1)
                .frame(width: 90, height: 90)

            Circle()
                .stroke(palette.textMuted.opacity(0.22), lineWidth: 1)
                .frame(width: 68, height: 68)

            Circle()
                .fill(isPlaying ? palette.accent : palette.primary)
                .frame(width: 38, height: 38)

            Circle()
                .fill(palette.bg)
                .frame(width: 10, height: 10)
        }
    }

    private func handleDrop(providers: [NSItemProvider]) -> Bool {
        let group = DispatchGroup()
        var urls: [URL] = []
        let lock = NSLock()

        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
            group.enter()
            provider.loadItem(forTypeIdentifier: UTType.fileURL.identifier, options: nil) { item, _ in
                defer { group.leave() }
                var resolved: URL?
                if let data = item as? Data {
                    resolved = URL(dataRepresentation: data, relativeTo: nil)
                } else if let direct = item as? URL {
                    resolved = direct
                } else if let str = item as? String {
                    resolved = URL(string: str)
                }
                if let url = resolved {
                    lock.lock()
                    urls.append(url)
                    lock.unlock()
                }
            }
        }

        group.notify(queue: .main) {
            if !urls.isEmpty {
                engine.addAudioFiles(urls: urls, playFirstAdded: true)
            }
        }
        return true
    }

    private func formatDuration(_ seconds: Double) -> String {
        guard seconds.isFinite && seconds > 0 else { return "0:00" }
        let total = Int(seconds.rounded(.down))
        let mins = total / 60
        let secs = total % 60
        return String(format: "%d:%02d", mins, secs)
    }
}
