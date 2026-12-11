import AppKit
import SwiftUI
import UniformTypeIdentifiers

@main
struct AetherEQApp: App {
    @StateObject private var store = EqAppStore()

    var body: some Scene {
        WindowGroup(id: "main") {
            MainConsoleView()
                .environmentObject(store)
                .frame(minWidth: 940, idealWidth: 1180, minHeight: 580, idealHeight: 700)
        }
        .windowStyle(.hiddenTitleBar)

        MenuBarExtra("AetherEQ", systemImage: store.bypassed ? "slider.vertical.3" : "waveform.path.ecg") {
            MenuBarControlView(store: store, engine: store.engine)
        }
        .menuBarExtraStyle(.window)
    }
}

private struct MenuBarControlView: View {
    @ObservedObject var store: EqAppStore
    @ObservedObject var engine: MacEqEngine
    @Environment(\.openWindow) private var openWindow

    var p: WadaPalette { store.palette }

    private var activeOutputName: String {
        engine.outputDevices.first(where: { $0.id == engine.selectedOutputDeviceID })?.name ?? "Headphones"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text("AetherEQ")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(p.primary)
                    Text(store.activePresetName)
                        .font(.system(size: 11))
                        .foregroundColor(p.textMuted)
                        .lineLimit(1)
                }

                Spacer()

                Button {
                    store.bypassed.toggle()
                } label: {
                    HStack(spacing: 5) {
                        Circle()
                            .fill(store.bypassed ? p.textMuted : p.accent)
                            .frame(width: 6, height: 6)
                        Text(store.bypassed ? "Bypassed" : "EQ On")
                            .font(.system(size: 11, weight: .semibold))
                    }
                    .padding(.horizontal, 9)
                    .padding(.vertical, 5)
                    .background(store.bypassed ? p.surfaceAlt : p.accent.opacity(0.16))
                    .foregroundColor(store.bypassed ? p.textMuted : p.accent)
                    .overlay(RoundedRectangle(cornerRadius: 8).stroke(store.bypassed ? p.border : p.accent, lineWidth: 1))
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)
            }

            // Quick Headphones Hardware Volume Control (works even with main window closed)
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Image(systemName: "headphones")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundColor(p.accent)
                    Text(activeOutputName)
                        .font(.system(size: 11.5, weight: .semibold))
                        .foregroundColor(p.text)
                        .lineLimit(1)
                    Spacer()
                    Text("\(Int((engine.hardwareOutputVolume * 100).rounded()))%")
                        .font(.system(size: 11, weight: .bold, design: .monospaced))
                        .foregroundColor(p.accent)
                    Button("100%") {
                        engine.setHardwareOutputVolume(1.0)
                    }
                    .buttonStyle(.plain)
                    .font(.system(size: 10, weight: .semibold, design: .monospaced))
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(p.surface)
                    .foregroundColor(p.primary)
                    .overlay(RoundedRectangle(cornerRadius: 5).stroke(p.border, lineWidth: 1))
                    .clipShape(RoundedRectangle(cornerRadius: 5))
                }

                Slider(
                    value: Binding(
                        get: { engine.hardwareOutputVolume },
                        set: { engine.setHardwareOutputVolume($0) }
                    ),
                    in: 0...1.0
                )
                .tint(p.accent)

                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        HStack {
                            Text("DSP Gain")
                                .foregroundColor(p.textMuted)
                            Spacer()
                            Text("\(Int((store.masterVolume * 100).rounded()))%")
                                .foregroundColor(p.primary)
                        }
                        .font(.system(size: 10, design: .monospaced))
                        Slider(value: $store.masterVolume, in: 0...1.5)
                            .tint(p.primary)
                    }

                    VStack(alignment: .leading, spacing: 2) {
                        HStack {
                            Text("Preamp")
                                .foregroundColor(p.textMuted)
                            Spacer()
                            Text(String(format: "%+.1f dB", store.currentPreamp))
                                .foregroundColor(p.text)
                        }
                        .font(.system(size: 10, design: .monospaced))
                        Slider(
                            value: Binding(
                                get: { store.currentPreamp },
                                set: { store.currentPreamp = $0 }
                            ),
                            in: -12...15,
                            step: 0.5
                        )
                        .tint(p.primary)
                    }
                }
            }
            .padding(10)
            .background(p.surfaceAlt)
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(p.border, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 10))

            // Mini Transport / Now Playing
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 1) {
                    if engine.sourceMode == .localFile, let track = engine.currentTrack {
                        Text(track.title)
                            .font(.system(size: 11.5, weight: .semibold))
                            .foregroundColor(p.text)
                            .lineLimit(1)
                        Text("\(track.artist) · \(track.formatLabel)")
                            .font(.system(size: 10, design: .monospaced))
                            .foregroundColor(p.textMuted)
                            .lineLimit(1)
                    } else {
                        Text(engine.sourceMode == .systemCapture ? "System Audio (BlackHole 2ch)" : "Local Lossless Player")
                            .font(.system(size: 11.5, weight: .semibold))
                            .foregroundColor(p.text)
                            .lineLimit(1)
                        Text(engine.isPlaying ? "EQ Active" : "Paused")
                            .font(.system(size: 10, design: .monospaced))
                            .foregroundColor(engine.isPlaying ? p.accent : p.textMuted)
                    }
                }

                Spacer()

                if engine.sourceMode == .localFile && !engine.queue.isEmpty {
                    Button { engine.prevTrack() } label: {
                        Image(systemName: "backward.end.fill")
                            .font(.system(size: 12))
                            .foregroundColor(p.text)
                    }
                    .buttonStyle(.plain)
                }

                Button { engine.togglePlayPause() } label: {
                    Image(systemName: engine.isPlaying ? "pause.fill" : "play.fill")
                        .font(.system(size: 12, weight: .bold))
                        .frame(width: 28, height: 28)
                        .background(p.primary)
                        .foregroundColor(p.bg)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)

                if engine.sourceMode == .localFile && !engine.queue.isEmpty {
                    Button { engine.nextTrack() } label: {
                        Image(systemName: "forward.end.fill")
                            .font(.system(size: 12))
                            .foregroundColor(p.text)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(9)
            .background(p.surfaceAlt)
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(p.border, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 10))

            // Quick EQ Presets
            VStack(alignment: .leading, spacing: 5) {
                Text("Quick Presets")
                    .font(.system(size: 10, weight: .semibold, design: .monospaced))
                    .foregroundColor(p.textMuted)
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 5) {
                    ForEach(MacEqPreset.factory.prefix(6)) { preset in
                        let active = store.activePresetId == preset.id
                        Button {
                            store.applyPreset(preset)
                        } label: {
                            Text(preset.name)
                                .font(.system(size: 10.5, weight: active ? .semibold : .medium))
                                .lineLimit(1)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 5)
                                .background(active ? p.primary : p.surfaceAlt)
                                .foregroundColor(active ? p.bg : p.text)
                                .overlay(RoundedRectangle(cornerRadius: 7).stroke(active ? p.primary : p.border, lineWidth: 1))
                                .clipShape(RoundedRectangle(cornerRadius: 7))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }

            Divider()

            HStack {
                Button {
                    NSApplication.shared.activate(ignoringOtherApps: true)
                    if let win = NSApplication.shared.windows.first(where: { $0.canBecomeMain && !($0 is NSPanel) }) {
                        if win.isMiniaturized {
                            win.deminiaturize(nil)
                        }
                        win.makeKeyAndOrderFront(nil)
                    } else {
                        openWindow(id: "main")
                    }
                } label: {
                    Text("Open AetherEQ Window")
                        .font(.system(size: 11.5, weight: .semibold))
                        .foregroundColor(p.primary)
                }
                .buttonStyle(.plain)

                Spacer()

                Button {
                    engine.restoreSystemOutputIfNeeded()
                    NSApplication.shared.terminate(nil)
                } label: {
                    Text("Quit")
                        .font(.system(size: 11.5, weight: .medium))
                        .foregroundColor(p.textMuted)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(14)
        .frame(width: 316)
        .background(p.bg)
        .foregroundColor(p.text)
    }
}

final class EqAppStore: ObservableObject {
    let engine = MacEqEngine()

    @Published var paletteId: String = WadaPalette.all[0].id {
        didSet { save() }
    }
    @Published var activeSlot: String = "A" {
        didSet { syncToEngine(); save() }
    }
    @Published var slotABands: [MacEqBand] = MacEqBand.default20
    @Published var slotBBands: [MacEqBand] = MacEqBand.default20
    @Published var slotAPreamp: Double = 0
    @Published var slotBPreamp: Double = 0
    @Published var slotAPresetId: String = "flat"
    @Published var slotBPresetId: String = "moondrop-chu2-bass"

    @Published var selectedBandIndex: Int = 3
    @Published var bypassed: Bool = false {
        didSet { syncToEngine(); save() }
    }
    @Published var autoGain: Bool = false {
        didSet { syncToEngine(); save() }
    }
    @Published var limiter: Bool = true {
        didSet { syncToEngine(); save() }
    }
    @Published var masterVolume: Double = 1.0 {
        didSet { syncToEngine(); save() }
    }
    @Published var customPresets: [MacEqPreset] = [] {
        didSet { save() }
    }

    var palette: WadaPalette {
        WadaPalette.all.first { $0.id == paletteId } ?? WadaPalette.all[0]
    }

    var currentBands: [MacEqBand] {
        get { activeSlot == "A" ? slotABands : slotBBands }
        set {
            if activeSlot == "A" { slotABands = newValue } else { slotBBands = newValue }
            syncToEngine()
            save()
        }
    }

    var currentPreamp: Double {
        get { activeSlot == "A" ? slotAPreamp : slotBPreamp }
        set {
            if activeSlot == "A" { slotAPreamp = newValue } else { slotBPreamp = newValue }
            syncToEngine()
            save()
        }
    }

    var activePresetId: String {
        get { activeSlot == "A" ? slotAPresetId : slotBPresetId }
        set {
            if activeSlot == "A" { slotAPresetId = newValue } else { slotBPresetId = newValue }
            save()
        }
    }

    var allPresets: [MacEqPreset] {
        MacEqPreset.factory + customPresets
    }

    var activePresetName: String {
        allPresets.first { $0.id == activePresetId }?.name ?? "Custom"
    }

    private let defaultsKey = "aethereq_macos_v1"

    init() {
        applyPresetSilently(MacEqPreset.factory[1], toSlot: "B")
        load()
        syncToEngine()
    }

    func syncToEngine() {
        engine.updateParameters(
            bands: currentBands,
            preamp: currentPreamp,
            bypassed: bypassed,
            autoGain: autoGain,
            limiter: limiter,
            masterVolume: masterVolume
        )
    }

    func setBandGain(index: Int, gain: Double) {
        var copy = currentBands
        guard copy.indices.contains(index) else { return }
        copy[index].gain = max(-12, min(12, gain))
        activePresetId = "custom"
        currentBands = copy
    }

    func updateSelectedBand(freq: Double? = nil, q: Double? = nil, kind: EqBandFilterKind? = nil) {
        var copy = currentBands
        guard copy.indices.contains(selectedBandIndex) else { return }
        if let freq { copy[selectedBandIndex].frequency = freq }
        if let q { copy[selectedBandIndex].q = q }
        if let kind { copy[selectedBandIndex].kind = kind }
        activePresetId = "custom"
        currentBands = copy
    }

    func resetSelectedBand() {
        var copy = currentBands
        guard copy.indices.contains(selectedBandIndex) else { return }
        let def = MacEqBand.default20[selectedBandIndex]
        copy[selectedBandIndex] = def
        activePresetId = "custom"
        currentBands = copy
    }

    func applyPreset(_ preset: MacEqPreset) {
        var copy = MacEqBand.default20
        for i in copy.indices {
            copy[i].gain = i < preset.gains.count ? preset.gains[i] : 0
        }
        currentBands = copy
        currentPreamp = preset.preamp
        activePresetId = preset.id
        if bypassed { bypassed = false }
    }

    private func applyPresetSilently(_ preset: MacEqPreset, toSlot: String) {
        var copy = MacEqBand.default20
        for i in copy.indices {
            copy[i].gain = i < preset.gains.count ? preset.gains[i] : 0
        }
        if toSlot == "A" {
            slotABands = copy; slotAPreamp = preset.preamp; slotAPresetId = preset.id
        } else {
            slotBBands = copy; slotBPreamp = preset.preamp; slotBPresetId = preset.id
        }
    }

    func copySlotToOther() {
        if activeSlot == "A" {
            slotBBands = slotABands
            slotBPreamp = slotAPreamp
            slotBPresetId = slotAPresetId
        } else {
            slotABands = slotBBands
            slotAPreamp = slotBPreamp
            slotAPresetId = slotBPresetId
        }
        save()
    }

    func saveCustomPreset(name: String) {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let preset = MacEqPreset(
            id: "custom-\(Int(Date().timeIntervalSince1970))",
            name: trimmed,
            isCustom: true,
            gains: currentBands.map(\.gain),
            preamp: currentPreamp
        )
        customPresets.append(preset)
        activePresetId = preset.id
    }

    private struct Persisted: Codable {
        var paletteId: String
        var activeSlot: String
        var slotABands: [MacEqBand]
        var slotBBands: [MacEqBand]
        var slotAPreamp: Double
        var slotBPreamp: Double
        var slotAPresetId: String
        var slotBPresetId: String
        var bypassed: Bool
        var autoGain: Bool
        var limiter: Bool
        var masterVolume: Double
        var customPresets: [MacEqPreset]
    }

    private func save() {
        let payload = Persisted(
            paletteId: paletteId,
            activeSlot: activeSlot,
            slotABands: slotABands,
            slotBBands: slotBBands,
            slotAPreamp: slotAPreamp,
            slotBPreamp: slotBPreamp,
            slotAPresetId: slotAPresetId,
            slotBPresetId: slotBPresetId,
            bypassed: bypassed,
            autoGain: autoGain,
            limiter: limiter,
            masterVolume: masterVolume,
            customPresets: customPresets
        )
        if let data = try? JSONEncoder().encode(payload) {
            UserDefaults.standard.set(data, forKey: defaultsKey)
        }
    }

    private func load() {
        guard let data = UserDefaults.standard.data(forKey: defaultsKey),
              let p = try? JSONDecoder().decode(Persisted.self, from: data) else { return }
        paletteId = p.paletteId
        activeSlot = p.activeSlot
        if p.slotABands.count == 20 { slotABands = p.slotABands }
        if p.slotBBands.count == 20 { slotBBands = p.slotBBands }
        slotAPreamp = p.slotAPreamp
        slotBPreamp = p.slotBPreamp
        slotAPresetId = p.slotAPresetId
        slotBPresetId = p.slotBPresetId
        bypassed = p.bypassed
        autoGain = p.autoGain
        limiter = p.limiter
        masterVolume = p.masterVolume
        customPresets = p.customPresets
    }
}

struct MainConsoleView: View {
    @EnvironmentObject var store: EqAppStore

    @State private var showPaletteSheet = false
    @State private var showBlackHoleGuide = false
    @State private var showSavePrompt = false
    @State private var newPresetName = ""
    @State private var showPlayerSidebar = true

    var body: some View {
        ConsoleBody(
            store: store,
            engine: store.engine,
            showPaletteSheet: $showPaletteSheet,
            showBlackHoleGuide: $showBlackHoleGuide,
            showSavePrompt: $showSavePrompt,
            newPresetName: $newPresetName,
            showPlayerSidebar: $showPlayerSidebar
        )
    }
}

private struct ConsoleBody: View {
    @ObservedObject var store: EqAppStore
    @ObservedObject var engine: MacEqEngine
    @Binding var showPaletteSheet: Bool
    @Binding var showBlackHoleGuide: Bool
    @Binding var showSavePrompt: Bool
    @Binding var newPresetName: String
    @Binding var showPlayerSidebar: Bool

    var p: WadaPalette { store.palette }

    var body: some View {
        ScrollView(.vertical, showsIndicators: true) {
            VStack(spacing: 11) {
                headerBar
                audioRoutingBar

                HStack(alignment: .top, spacing: 12) {
                    mainEqCard
                        .frame(maxWidth: .infinity)

                    if showPlayerSidebar {
                        MacPlayerPanel(
                            engine: engine,
                            palette: p,
                            onAddFiles: openAudioFileDialog
                        )
                        .frame(width: 288)
                    }
                }

                bottomStageBar
            }
            .padding(14)
        }
        .background(p.bg)
        .foregroundColor(p.text)
        .animation(.easeInOut(duration: 0.25), value: store.paletteId)
        .animation(.easeInOut(duration: 0.22), value: showPlayerSidebar)
        .onChange(of: engine.sourceMode) { mode in
            if mode == .localFile && !showPlayerSidebar {
                showPlayerSidebar = true
            }
        }
        .sheet(isPresented: $showPaletteSheet) {
            paletteSheet
        }
        .sheet(isPresented: $showBlackHoleGuide) {
            blackHoleGuideSheet
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.willTerminateNotification)) { _ in
            engine.restoreSystemOutputIfNeeded()
        }
    }

    private var headerBar: some View {
        HStack(spacing: 12) {
            HStack(spacing: 10) {
                Text("AetherEQ")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundColor(p.primary)
                    .padding(.leading, 68)

                Button {
                    showPaletteSheet = true
                } label: {
                    HStack(spacing: 6) {
                        Text(p.shortName)
                            .font(.system(size: 12, weight: .medium))
                            .foregroundColor(p.text)
                        HStack(spacing: 3) {
                            RoundedRectangle(cornerRadius: 2).fill(p.bg)
                                .overlay(RoundedRectangle(cornerRadius: 2).stroke(p.border, lineWidth: 0.75))
                                .frame(width: 10, height: 10)
                            RoundedRectangle(cornerRadius: 2).fill(p.primary).frame(width: 10, height: 10)
                            RoundedRectangle(cornerRadius: 2).fill(p.accent).frame(width: 10, height: 10)
                        }
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(p.surface)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(p.border, lineWidth: 1))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .buttonStyle(.plain)
            }

            Spacer()

            Text("macOS Native · 20-Band CoreAudio DSP · Slot \(store.activeSlot)")
                .font(.system(size: 11, design: .monospaced))
                .foregroundColor(p.textMuted)

            Spacer()

            HStack(spacing: 8) {
                Button {
                    showPlayerSidebar.toggle()
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "music.note.list")
                            .font(.system(size: 11, weight: .semibold))
                        Text("Player")
                            .font(.system(size: 11.5, weight: .semibold))
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(showPlayerSidebar ? p.primary.opacity(0.16) : p.surface)
                    .foregroundColor(showPlayerSidebar ? p.primary : p.textMuted)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(showPlayerSidebar ? p.primary : p.border, lineWidth: 1))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .buttonStyle(.plain)

                Button {
                    store.bypassed.toggle()
                } label: {
                    HStack(spacing: 6) {
                        Circle()
                            .fill(store.bypassed ? p.textMuted : p.accent)
                            .frame(width: 7, height: 7)
                        Text(store.bypassed ? "Bypassed" : "EQ On")
                            .font(.system(size: 12, weight: .semibold))
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(store.bypassed ? p.surface : p.accent.opacity(0.15))
                    .foregroundColor(store.bypassed ? p.textMuted : p.accent)
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(store.bypassed ? p.border : p.accent, lineWidth: 1))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var audioRoutingBar: some View {
        HStack(spacing: 10) {
            Button {
                engine.togglePlayPause()
            } label: {
                Image(systemName: engine.isPlaying ? "pause.fill" : "play.fill")
                    .font(.system(size: 13, weight: .bold))
                    .frame(width: 34, height: 34)
                    .background(p.primary)
                    .foregroundColor(p.bg)
                    .clipShape(RoundedRectangle(cornerRadius: 9))
            }
            .buttonStyle(.plain)

            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Circle()
                        .fill(engine.hasLiveSignal ? p.accent : p.textMuted.opacity(0.45))
                        .frame(width: 7, height: 7)
                    Text(engine.statusMessage)
                        .font(.system(size: 11.5, weight: .semibold))
                        .foregroundColor(p.text)
                        .lineLimit(1)
                }
                Text("Play FLAC/ALAC directly or switch to System Audio (BlackHole 2ch) · Click Menu Bar icon for instant volume")
                    .font(.system(size: 10.5))
                    .foregroundColor(p.textMuted)
                    .lineLimit(1)
            }

            Spacer(minLength: 8)

            // Quick inline Headphones volume right in the top bar so it's always reachable without scrolling/maximizing
            HStack(spacing: 5) {
                Image(systemName: "headphones")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundColor(p.accent)
                Slider(
                    value: Binding(
                        get: { engine.hardwareOutputVolume },
                        set: { engine.setHardwareOutputVolume($0) }
                    ),
                    in: 0...1.0
                )
                .tint(p.accent)
                .frame(width: 82)
                Text("\(Int((engine.hardwareOutputVolume * 100).rounded()))%")
                    .font(.system(size: 10.5, weight: .semibold, design: .monospaced))
                    .foregroundColor(p.text)
                    .frame(width: 34, alignment: .trailing)
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .background(p.surfaceAlt)
            .overlay(RoundedRectangle(cornerRadius: 9).stroke(p.border, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 9))

            Picker("", selection: Binding(
                get: { engine.sourceMode },
                set: { engine.switchSourceMode($0) }
            )) {
                ForEach(MacSourceMode.allCases, id: \.self) { mode in
                    Text(mode.rawValue).tag(mode)
                }
            }
            .labelsHidden()
            .frame(width: 175)

            if engine.sourceMode == .systemCapture {
                Picker("In", selection: Binding(
                    get: { engine.selectedInputDeviceID },
                    set: {
                        engine.selectedInputDeviceID = $0
                        engine.startSystemCapture()
                    }
                )) {
                    ForEach(engine.inputDevices) { dev in
                        Text(dev.name).tag(dev.id)
                    }
                }
                .frame(width: 145)
            } else {
                Button("Add Songs…") {
                    openAudioFileDialog()
                }
                .buttonStyle(.bordered)
            }

            Picker("Out", selection: Binding(
                get: { engine.selectedOutputDeviceID },
                set: { engine.selectOutputDevice($0) }
            )) {
                ForEach(engine.outputDevices) { dev in
                    Text(dev.name).tag(dev.id)
                }
            }
            .frame(width: 155)

            Button("BlackHole Guide") {
                showBlackHoleGuide = true
            }
            .buttonStyle(.plain)
            .font(.system(size: 10.5, weight: .semibold))
            .padding(.horizontal, 9)
            .padding(.vertical, 6)
            .background(p.surfaceAlt)
            .foregroundColor(p.accent)
            .overlay(RoundedRectangle(cornerRadius: 9).stroke(p.border, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 9))
        }
        .padding(10)
        .background(p.surface)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(p.border, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private var mainEqCard: some View {
        VStack(spacing: 10) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("20-Band Audiophile Equalizer")
                        .font(.system(size: 14.5, weight: .semibold))
                        .foregroundColor(p.text)
                    Text("25Hz–16kHz AVAudioUnitEQ · 2048-pt Accelerate FFT · 0.1 dB precision")
                        .font(.system(size: 10.5))
                        .foregroundColor(p.textMuted)
                }
                Spacer()

                HStack(spacing: 6) {
                    HStack(spacing: 2) {
                        slotBtn("A")
                        slotBtn("B")
                    }
                    .padding(3)
                    .background(p.surfaceAlt)
                    .overlay(RoundedRectangle(cornerRadius: 9).stroke(p.border, lineWidth: 1))
                    .clipShape(RoundedRectangle(cornerRadius: 9))

                    toolbarBtn("\(store.activeSlot)→\(store.activeSlot == "A" ? "B" : "A")") {
                        store.copySlotToOther()
                    }
                    toolbarBtn("+ Save") {
                        showSavePrompt.toggle()
                    }
                    toolbarBtn("Flat") {
                        store.applyPreset(MacEqPreset.factory[0])
                    }
                }
            }

            if showSavePrompt {
                HStack(spacing: 8) {
                    TextField("Preset name (e.g. Chu II Harman)", text: $newPresetName)
                        .textFieldStyle(.roundedBorder)
                    Button("Save Curve") {
                        store.saveCustomPreset(name: newPresetName)
                        newPresetName = ""
                        showSavePrompt = false
                    }
                    .buttonStyle(.borderedProminent)
                }
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 7) {
                    ForEach(store.allPresets) { preset in
                        let active = store.activePresetId == preset.id
                        Button {
                            store.applyPreset(preset)
                        } label: {
                            Text(preset.name)
                                .font(.system(size: 11, weight: active ? .semibold : .medium))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(active ? p.primary : p.surfaceAlt)
                                .foregroundColor(active ? p.bg : p.text)
                                .overlay(RoundedRectangle(cornerRadius: 8).stroke(active ? p.primary : p.border, lineWidth: 1))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }

            EqCurveView(
                bands: store.currentBands,
                selectedBandIndex: $store.selectedBandIndex,
                bypassed: store.bypassed,
                isPlaying: engine.isPlaying,
                spectrumBins: engine.spectrumBins,
                peakDbfs: engine.peakDbfs,
                hasLiveSignal: engine.hasLiveSignal,
                palette: p,
                onChangeGain: { idx, gain in
                    store.setBandGain(index: idx, gain: gain)
                }
            )

            // 20 Precision Channel Sliders
            HStack(spacing: 4) {
                ForEach(store.currentBands.indices, id: \.self) { idx in
                    let band = store.currentBands[idx]
                    let isSel = store.selectedBandIndex == idx
                    VStack(spacing: 4) {
                        Text(String(format: "%+.1f", band.gain))
                            .font(.system(size: 9, weight: .semibold, design: .monospaced))
                            .foregroundColor(isSel ? p.accent : p.textMuted)
                            .lineLimit(1)

                        VerticalFader(
                            value: Binding(
                                get: { store.currentBands[idx].gain },
                                set: { store.setBandGain(index: idx, gain: $0) }
                            ),
                            isSelected: isSel,
                            bypassed: store.bypassed,
                            palette: p
                        )
                        .onTapGesture {
                            store.selectedBandIndex = idx
                        }

                        Text(band.label)
                            .font(.system(size: 9, weight: isSel ? .bold : .medium, design: .monospaced))
                            .foregroundColor(isSel ? p.accent : p.textMuted)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 3)
                    .background(isSel ? p.surfaceAlt.opacity(0.7) : Color.clear)
                    .clipShape(RoundedRectangle(cornerRadius: 7))
                }
            }
            .frame(height: 142)

            // Selected Band Parametric Inspector
            if store.currentBands.indices.contains(store.selectedBandIndex) {
                let b = store.currentBands[store.selectedBandIndex]
                HStack(spacing: 12) {
                    Text("Band \(store.selectedBandIndex + 1) · \(Int(b.frequency.rounded())) Hz")
                        .font(.system(size: 11, weight: .semibold, design: .monospaced))
                        .foregroundColor(p.accent)

                    HStack(spacing: 6) {
                        Text("Freq")
                            .font(.system(size: 11))
                            .foregroundColor(p.textMuted)
                        Slider(
                            value: Binding(
                                get: { b.frequency },
                                set: { store.updateSelectedBand(freq: $0.rounded()) }
                            ),
                            in: max(18, b.defaultFrequency * 0.65)...min(20000, b.defaultFrequency * 1.45)
                        )
                        .frame(width: 115)
                    }

                    HStack(spacing: 6) {
                        Text("Q \(String(format: "%.1f", b.q))")
                            .font(.system(size: 11, design: .monospaced))
                            .foregroundColor(p.textMuted)
                        Slider(
                            value: Binding(
                                get: { b.q },
                                set: { store.updateSelectedBand(q: ($0 * 10).rounded() / 10) }
                            ),
                            in: 0.4...8.0
                        )
                        .frame(width: 100)
                    }

                    Picker("", selection: Binding(
                        get: { b.kind },
                        set: { store.updateSelectedBand(kind: $0) }
                    )) {
                        Text("Peaking").tag(EqBandFilterKind.peaking)
                        Text("Low Shelf").tag(EqBandFilterKind.lowShelf)
                        Text("High Shelf").tag(EqBandFilterKind.highShelf)
                    }
                    .labelsHidden()
                    .frame(width: 105)

                    Spacer()

                    toolbarBtn("Reset Band") {
                        store.resetSelectedBand()
                    }
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(p.surfaceAlt)
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(p.border, lineWidth: 1))
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        }
        .padding(12)
        .background(p.surface)
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(p.border, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }

    private var bottomStageBar: some View {
        HStack(spacing: 14) {
            HStack(spacing: 6) {
                Text("Preamp")
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundColor(p.textMuted)
                Slider(
                    value: Binding(
                        get: { store.currentPreamp },
                        set: { store.currentPreamp = $0 }
                    ),
                    in: -12...15,
                    step: 0.5
                )
                .frame(width: 105)
                Text(String(format: "%+.1f dB", store.currentPreamp))
                    .font(.system(size: 11, weight: .semibold, design: .monospaced))
                    .foregroundColor(p.accent)
                    .frame(width: 56, alignment: .trailing)
            }

            HStack(spacing: 6) {
                Text("Gain")
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundColor(p.textMuted)
                Slider(value: $store.masterVolume, in: 0...1.5)
                    .frame(width: 95)
                Text("\(Int((store.masterVolume * 100).rounded()))%")
                    .font(.system(size: 11, weight: .semibold, design: .monospaced))
                    .foregroundColor(p.primary)
                    .frame(width: 40, alignment: .trailing)
            }

            HStack(spacing: 6) {
                Text("Headphones")
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundColor(p.textMuted)
                Slider(
                    value: Binding(
                        get: { engine.hardwareOutputVolume },
                        set: { engine.setHardwareOutputVolume($0) }
                    ),
                    in: 0...1.0
                )
                .frame(width: 95)
                Text("\(Int((engine.hardwareOutputVolume * 100).rounded()))%")
                    .font(.system(size: 11, weight: .semibold, design: .monospaced))
                    .foregroundColor(p.text)
                    .frame(width: 38, alignment: .trailing)
            }

            Spacer()

            Toggle("Auto-Gain", isOn: $store.autoGain)
                .toggleStyle(.switch)
                .font(.system(size: 11.5, weight: .medium))

            Toggle("Limiter", isOn: $store.limiter)
                .toggleStyle(.switch)
                .font(.system(size: 11.5, weight: .medium))
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(p.surface)
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(p.border, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private func slotBtn(_ slot: String) -> some View {
        let active = store.activeSlot == slot
        return Button(slot) {
            store.activeSlot = slot
        }
        .buttonStyle(.plain)
        .font(.system(size: 11, weight: .bold, design: .monospaced))
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .background(active ? p.primary : Color.clear)
        .foregroundColor(active ? p.bg : p.textMuted)
        .clipShape(RoundedRectangle(cornerRadius: 7))
    }

    private func toolbarBtn(_ title: String, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .buttonStyle(.plain)
            .font(.system(size: 11, weight: .medium))
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(p.surfaceAlt)
            .foregroundColor(p.text)
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(p.border, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    private func openAudioFileDialog() {
        let panel = NSOpenPanel()
        var types: [UTType] = [.audio, .folder]
        for ext in MacMetadataLoader.supportedExtensions {
            if let ut = UTType(filenameExtension: ext) {
                types.append(ut)
            }
        }
        panel.allowedContentTypes = types
        panel.allowsMultipleSelection = true
        panel.canChooseDirectories = true
        if panel.runModal() == .OK, !panel.urls.isEmpty {
            showPlayerSidebar = true
            engine.addAudioFiles(urls: panel.urls, playFirstAdded: true)
        }
    }

    private var paletteSheet: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Sanzo Wada · 3-Color Combinations")
                    .font(.headline)
                Spacer()
                Button("Done") { showPaletteSheet = false }
            }
            ScrollView {
                VStack(spacing: 8) {
                    ForEach(WadaPalette.all) { item in
                        let sel = item.id == store.paletteId
                        Button {
                            store.paletteId = item.id
                            showPaletteSheet = false
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(item.name)
                                        .font(.system(size: 13, weight: sel ? .bold : .medium))
                                        .foregroundColor(sel ? item.accent : p.text)
                                    Text("\(item.code) · \(item.isDark ? "Dark" : "Paper Light")")
                                        .font(.system(size: 11, design: .monospaced))
                                        .foregroundColor(p.textMuted)
                                }
                                Spacer()
                                HStack(spacing: 5) {
                                    Circle().fill(item.bg).overlay(Circle().stroke(p.border, lineWidth: 1)).frame(width: 15, height: 15)
                                    Circle().fill(item.primary).frame(width: 15, height: 15)
                                    Circle().fill(item.accent).frame(width: 15, height: 15)
                                }
                            }
                            .padding(10)
                            .background(sel ? p.surfaceAlt : p.surface)
                            .overlay(RoundedRectangle(cornerRadius: 10).stroke(sel ? item.accent : p.border, lineWidth: 1))
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .padding(18)
        .frame(width: 390, height: 470)
        .background(p.bg)
        .foregroundColor(p.text)
    }

    private var blackHoleGuideSheet: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Equalize Spotify, YouTube & All Mac Audio")
                    .font(.headline)
                Spacer()
                Button("Close") { showBlackHoleGuide = false }
            }
            Text("macOS doesn't let apps intercept Spotify/Chrome directly without a virtual loopback driver. Follow these 3 quick steps once:")
                .font(.system(size: 12.5))
                .foregroundColor(p.textMuted)
            VStack(alignment: .leading, spacing: 8) {
                Text("1. Install BlackHole 2ch (brew install blackhole-2ch or existential.audio/blackhole) and reboot once.")
                Text("2. In AetherEQ, switch Local Audio File → System Audio (BlackHole / Input) and click Allow on the Microphone prompt.")
                Text("3. Keep In = BlackHole 2ch and Out = your headphones/speakers—AetherEQ routes Mac audio automatically.")
            }
            .font(.system(size: 12.5))
            Spacer()
        }
        .padding(20)
        .frame(width: 470, height: 240)
        .background(p.bg)
        .foregroundColor(p.text)
    }
}

private struct VerticalFader: View {
    @Binding var value: Double
    let isSelected: Bool
    let bypassed: Bool
    let palette: WadaPalette

    var body: some View {
        GeometryReader { geo in
            let h = max(20, geo.size.height)
            let w = geo.size.width
            let norm = CGFloat((value + 12.0) / 24.0)
            let thumbY = (1.0 - norm) * (h - 14) + 7
            let midY = h / 2

            ZStack {
                RoundedRectangle(cornerRadius: 2)
                    .fill(palette.border)
                    .frame(width: 4, height: h - 10)

                let fillTop = min(midY, thumbY)
                let fillH = abs(thumbY - midY)
                RoundedRectangle(cornerRadius: 2)
                    .fill(bypassed ? palette.textMuted : (isSelected ? palette.accent : palette.primary))
                    .frame(width: 4, height: fillH)
                    .position(x: w / 2, y: fillTop + fillH / 2)

                RoundedRectangle(cornerRadius: 3)
                    .fill(isSelected ? palette.accent : palette.text)
                    .overlay(RoundedRectangle(cornerRadius: 3).stroke(palette.bg, lineWidth: 1.5))
                    .frame(width: 18, height: 10)
                    .position(x: w / 2, y: thumbY)
            }
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { drag in
                        let clampedY = max(7, min(h - 7, drag.location.y))
                        let ratio = 1.0 - Double((clampedY - 7) / max(1, h - 14))
                        let rawDb = -12.0 + ratio * 24.0
                        let snapped = (max(-12.0, min(12.0, rawDb)) * 10.0).rounded() / 10.0
                        value = snapped
                    }
            )
        }
    }
}
