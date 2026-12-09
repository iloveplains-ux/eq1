import Accelerate
import AudioToolbox
import AVFoundation
import CoreAudio
import Foundation
import os

struct MacAudioDevice: Identifiable, Hashable {
    let id: AudioDeviceID
    let name: String
    let inputChannels: Int
    let outputChannels: Int

    var isBlackHoleOrVirtual: Bool {
        let lower = name.lowercased()
        return lower.contains("blackhole") || lower.contains("loopback") || lower.contains("soundflower")
    }
}

enum MacSourceMode: String, CaseIterable {
    case localFile = "Local Audio File"
    case systemCapture = "System Audio (BlackHole / Input)"
}

private final class StereoRingBuffer {
    private let capacity: Int
    private var left: [Float]
    private var right: [Float]
    private var readIndex = 0
    private var writeIndex = 0
    private var available = 0
    private var lock = os_unfair_lock_s()

    init(capacity: Int = 65536) {
        self.capacity = capacity
        self.left = [Float](repeating: 0, count: capacity)
        self.right = [Float](repeating: 0, count: capacity)
    }

    func reset() {
        os_unfair_lock_lock(&lock)
        readIndex = 0
        writeIndex = 0
        available = 0
        os_unfair_lock_unlock(&lock)
    }

    func push(leftPtr: UnsafePointer<Float>, rightPtr: UnsafePointer<Float>, count: Int) {
        os_unfair_lock_lock(&lock)
        for i in 0..<count {
            left[writeIndex] = leftPtr[i]
            right[writeIndex] = rightPtr[i]
            writeIndex = (writeIndex + 1) % capacity
            if available < capacity {
                available += 1
            } else {
                readIndex = (readIndex + 1) % capacity
            }
        }
        os_unfair_lock_unlock(&lock)
    }

    func pop(leftOut: UnsafeMutablePointer<Float>, rightOut: UnsafeMutablePointer<Float>, count: Int) {
        os_unfair_lock_lock(&lock)
        let toRead = min(count, available)
        for i in 0..<toRead {
            leftOut[i] = left[readIndex]
            rightOut[i] = right[readIndex]
            readIndex = (readIndex + 1) % capacity
            available -= 1
        }
        os_unfair_lock_unlock(&lock)

        if toRead < count {
            for i in toRead..<count {
                leftOut[i] = 0
                rightOut[i] = 0
            }
        }
    }
}

final class MacEqEngine: ObservableObject {
    static let spectrumBinCount = 64

    @Published var inputDevices: [MacAudioDevice] = []
    @Published var outputDevices: [MacAudioDevice] = []
    @Published var selectedInputDeviceID: AudioDeviceID = 0
    @Published var selectedOutputDeviceID: AudioDeviceID = 0
    @Published var sourceMode: MacSourceMode = .localFile

    @Published var loadedFileName: String?
    @Published var isPlaying: Bool = false
    @Published var statusMessage: String = "Ready — Load an audio file or switch to BlackHole 2ch for Spotify/YouTube"

    @Published var spectrumBins: [Float] = [Float](repeating: 0, count: spectrumBinCount)
    @Published var peakDbfs: Float = -60
    @Published var hasLiveSignal: Bool = false

    private let outputEngine = AVAudioEngine()
    private var captureEngine: AVAudioEngine?
    private let playerNode = AVAudioPlayerNode()
    private let inputMixer = AVAudioMixerNode()
    private var liveSourceNode: AVAudioSourceNode?
    private let eqUnit = AVAudioUnitEQ(numberOfBands: 20)
    private let limiterUnit = AVAudioUnitEffect(
        audioComponentDescription: AudioComponentDescription(
            componentType: kAudioUnitType_Effect,
            componentSubType: kAudioUnitSubType_PeakLimiter,
            componentManufacturer: kAudioUnitManufacturer_Apple,
            componentFlags: 0,
            componentFlagsMask: 0
        )
    )

    private let ringBuffer = StereoRingBuffer()
    private var audioFile: AVAudioFile?
    private var fileTimer: Timer?
    private var lastSignalTime: CFAbsoluteTime = 0

    // FFT setup (2048-point real FFT via Accelerate)
    private let fftSize = 2048
    private let log2n: vDSP_Length = 11
    private let fftSetup: FFTSetup?
    private let hannWindow: [Float]
    private var fftReal: [Float]
    private var fftImag: [Float]
    private var fftMags: [Float]
    private var smoothedBins = [Float](repeating: 0, count: spectrumBinCount)
    private let logFreqs: [Float]

    private var bands: [MacEqBand] = MacEqBand.default20
    private var preampDb: Double = 0
    private var bypassed: Bool = false
    private var autoGainEnabled: Bool = false
    private var limiterEnabled: Bool = true
    private var masterVolume: Double = 0.85

    init() {
        self.fftSetup = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2))
        var win = [Float](repeating: 0, count: fftSize)
        vDSP_hann_window(&win, vDSP_Length(fftSize), Int32(vDSP_HANN_NORM))
        self.hannWindow = win
        self.fftReal = [Float](repeating: 0, count: fftSize / 2)
        self.fftImag = [Float](repeating: 0, count: fftSize / 2)
        self.fftMags = [Float](repeating: 0, count: fftSize / 2)

        let minLog = log10(25.0)
        let maxLog = log10(16000.0)
        self.logFreqs = (0..<Self.spectrumBinCount).map { i in
            Float(pow(10.0, minLog + (Double(i) / Double(Self.spectrumBinCount - 1)) * (maxLog - minLog)))
        }

        refreshDevices()
        installDeviceChangeListener()
        setupOutputGraph(sampleRate: 48000)
        applyBands(bands)
    }

    deinit {
        stopCaptureEngine()
        outputEngine.stop()
        if let fftSetup {
            vDSP_destroy_fftsetup(fftSetup)
        }
    }

    // MARK: - CoreAudio Device Enumeration

    func refreshDevices() {
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDevices,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size) == noErr,
              size > 0 else { return }

        let count = Int(size) / MemoryLayout<AudioDeviceID>.size
        var ids = [AudioDeviceID](repeating: 0, count: count)
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids) == noErr else { return }

        let all = ids.map { id in
            MacAudioDevice(
                id: id,
                name: deviceName(id),
                inputChannels: channelCount(id, scope: kAudioDevicePropertyScopeInput),
                outputChannels: channelCount(id, scope: kAudioDevicePropertyScopeOutput)
            )
        }

        let inputs = all.filter { $0.inputChannels > 0 }
        let outputs = all.filter { $0.outputChannels > 0 }
        let defaultOut = defaultDeviceID(selector: kAudioHardwarePropertyDefaultOutputDevice)

        DispatchQueue.main.async {
            self.inputDevices = inputs
            self.outputDevices = outputs
            if self.selectedOutputDeviceID == 0 || !outputs.contains(where: { $0.id == self.selectedOutputDeviceID }) {
                self.selectedOutputDeviceID = defaultOut != 0 ? defaultOut : (outputs.first?.id ?? 0)
            }
            if self.selectedInputDeviceID == 0 || !inputs.contains(where: { $0.id == self.selectedInputDeviceID }) {
                self.selectedInputDeviceID = inputs.first(where: { $0.isBlackHoleOrVirtual })?.id ?? (inputs.first?.id ?? 0)
            }
        }
    }

    private func installDeviceChangeListener() {
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDevices,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &addr, DispatchQueue.main) { [weak self] _, _ in
            self?.refreshDevices()
        }
    }

    private func defaultDeviceID(selector: AudioObjectPropertySelector) -> AudioDeviceID {
        var devID: AudioDeviceID = 0
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: selector,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &devID)
        return devID
    }

    private func deviceName(_ deviceID: AudioDeviceID) -> String {
        var name: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioObjectPropertyName,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        let status = AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, &name)
        if status == noErr, let str = name?.takeRetainedValue() {
            return str as String
        }
        return "Audio Device \(deviceID)"
    }

    private func channelCount(_ deviceID: AudioDeviceID, scope: AudioObjectPropertyScope) -> Int {
        var size: UInt32 = 0
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyStreamConfiguration,
            mScope: scope,
            mElement: kAudioObjectPropertyElementMain
        )
        guard AudioObjectGetPropertyDataSize(deviceID, &addr, 0, nil, &size) == noErr, size > 0 else { return 0 }
        let raw = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: MemoryLayout<AudioBufferList>.alignment)
        defer { raw.deallocate() }
        guard AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, raw) == noErr else { return 0 }
        let list = UnsafeMutableAudioBufferListPointer(raw.assumingMemoryBound(to: AudioBufferList.self))
        return list.reduce(0) { $0 + Int($1.mNumberChannels) }
    }

    // MARK: - Output Audio Graph (Player + Live Source -> 20-Band EQ -> Limiter -> Output)

    private func setupOutputGraph(sampleRate: Double) {
        outputEngine.stop()
        outputEngine.reset()

        let stereoFormat = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 2)!

        let source = AVAudioSourceNode(format: stereoFormat) { [weak self] _, _, frameCount, audioBufferList -> OSStatus in
            guard let self else { return noErr }
            let abl = UnsafeMutableAudioBufferListPointer(audioBufferList)
            guard abl.count >= 2,
                  let leftPtr = abl[0].mData?.assumingMemoryBound(to: Float.self),
                  let rightPtr = abl[1].mData?.assumingMemoryBound(to: Float.self) else {
                return noErr
            }
            if self.sourceMode == .systemCapture && self.isPlaying {
                self.ringBuffer.pop(leftOut: leftPtr, rightOut: rightPtr, count: Int(frameCount))
            } else {
                memset(leftPtr, 0, Int(frameCount) * MemoryLayout<Float>.size)
                memset(rightPtr, 0, Int(frameCount) * MemoryLayout<Float>.size)
            }
            return noErr
        }
        self.liveSourceNode = source

        outputEngine.attach(playerNode)
        outputEngine.attach(source)
        outputEngine.attach(inputMixer)
        outputEngine.attach(eqUnit)
        outputEngine.attach(limiterUnit)

        outputEngine.connect(playerNode, to: inputMixer, format: nil)
        outputEngine.connect(source, to: inputMixer, format: stereoFormat)
        outputEngine.connect(inputMixer, to: eqUnit, format: stereoFormat)
        outputEngine.connect(eqUnit, to: limiterUnit, format: nil)
        outputEngine.connect(limiterUnit, to: outputEngine.mainMixerNode, format: nil)

        applyOutputDeviceSelection()

        limiterUnit.removeTap(onBus: 0)
        limiterUnit.installTap(onBus: 0, bufferSize: AVAudioFrameCount(fftSize), format: nil) { [weak self] buffer, _ in
            self?.processSpectrum(buffer)
        }

        do {
            outputEngine.prepare()
            try outputEngine.start()
        } catch {
            DispatchQueue.main.async {
                self.statusMessage = "Audio engine start warning: \(error.localizedDescription)"
            }
        }
    }

    func selectOutputDevice(_ deviceID: AudioDeviceID) {
        selectedOutputDeviceID = deviceID
        let wasCapturing = (sourceMode == .systemCapture && isPlaying)
        let wasPlayingFile = (sourceMode == .localFile && isPlaying)

        if wasPlayingFile {
            playerNode.pause()
        }
        outputEngine.stop()
        applyOutputDeviceSelection()
        do {
            try outputEngine.start()
            if wasPlayingFile {
                playerNode.play()
            } else if wasCapturing {
                startSystemCapture()
            }
        } catch {
            statusMessage = "Failed switching output: \(error.localizedDescription)"
        }
    }

    private func applyOutputDeviceSelection() {
        guard selectedOutputDeviceID != 0,
              let outputAU = outputEngine.outputNode.audioUnit else { return }
        var devID = selectedOutputDeviceID
        AudioUnitSetProperty(
            outputAU,
            kAudioOutputUnitProperty_CurrentDevice,
            kAudioUnitScope_Global,
            0,
            &devID,
            UInt32(MemoryLayout<AudioDeviceID>.size)
        )
    }

    // MARK: - Playback & System Audio Capture

    func loadLocalFile(url: URL) {
        stopAllPlayback()
        sourceMode = .localFile
        do {
            let file = try AVAudioFile(forReading: url)
            audioFile = file
            loadedFileName = url.lastPathComponent
            if !outputEngine.isRunning {
                try outputEngine.start()
            }
            outputEngine.disconnectNodeOutput(playerNode)
            outputEngine.connect(playerNode, to: inputMixer, format: file.processingFormat)
            scheduleFileFromStart()
            playerNode.play()
            isPlaying = true
            statusMessage = "Playing \(url.lastPathComponent) through 20-Band EQ"
        } catch {
            statusMessage = "Could not load file: \(error.localizedDescription)"
        }
    }

    private func scheduleFileFromStart() {
        guard let file = audioFile else { return }
        playerNode.stop()
        file.framePosition = 0
        playerNode.scheduleFile(file, at: nil) { [weak self] in
            DispatchQueue.main.async {
                guard let self, self.sourceMode == .localFile, self.isPlaying else { return }
                self.scheduleFileFromStart()
                self.playerNode.play()
            }
        }
    }

    func togglePlayPause() {
        if sourceMode == .systemCapture {
            if isPlaying {
                stopCaptureEngine()
                isPlaying = false
                statusMessage = "System audio pass-through paused"
            } else {
                startSystemCapture()
            }
        } else {
            guard audioFile != nil else {
                statusMessage = "Choose an audio file first or switch to System Audio"
                return
            }
            if isPlaying {
                playerNode.pause()
                isPlaying = false
                statusMessage = "Paused"
            } else {
                if !outputEngine.isRunning {
                    try? outputEngine.start()
                }
                playerNode.play()
                isPlaying = true
                statusMessage = "Playing \(loadedFileName ?? "Audio")"
            }
        }
    }

    func switchSourceMode(_ mode: MacSourceMode) {
        stopAllPlayback()
        sourceMode = mode
        if mode == .systemCapture {
            startSystemCapture()
        } else {
            statusMessage = loadedFileName != nil ? "Ready: \(loadedFileName!)" : "Load an audio file to play"
        }
    }

    func startSystemCapture() {
        stopAllPlayback()
        sourceMode = .systemCapture
        ringBuffer.reset()

        guard selectedInputDeviceID != 0 else {
            statusMessage = "No input device found (install BlackHole 2ch for Spotify/YouTube)"
            return
        }
        if selectedInputDeviceID == selectedOutputDeviceID {
            statusMessage = "Input and Output cannot be the same device (would cause feedback loop)"
            return
        }

        let cap = AVAudioEngine()
        if let inputAU = cap.inputNode.audioUnit {
            var devID = selectedInputDeviceID
            AudioUnitSetProperty(
                inputAU,
                kAudioOutputUnitProperty_CurrentDevice,
                kAudioUnitScope_Global,
                1,
                &devID,
                UInt32(MemoryLayout<AudioDeviceID>.size)
            )
        }

        let hwFormat = cap.inputNode.inputFormat(forBus: 0)
        guard hwFormat.channelCount > 0, hwFormat.sampleRate > 0 else {
            statusMessage = "Selected input has no active channels or lacks Microphone permission"
            return
        }

        if abs(outputEngine.outputNode.outputFormat(forBus: 0).sampleRate - hwFormat.sampleRate) > 1 {
            setupOutputGraph(sampleRate: hwFormat.sampleRate)
            applyBands(bands)
        } else if !outputEngine.isRunning {
            try? outputEngine.start()
        }

        cap.inputNode.installTap(onBus: 0, bufferSize: 512, format: hwFormat) { [weak self] pcm, _ in
            guard let self, let data = pcm.floatChannelData else { return }
            let count = Int(pcm.frameLength)
            let left = data[0]
            let right = pcm.format.channelCount > 1 ? data[1] : data[0]
            self.ringBuffer.push(leftPtr: left, rightPtr: right, count: count)
        }

        do {
            cap.prepare()
            try cap.start()
            captureEngine = cap
            isPlaying = true
            let inName = inputDevices.first(where: { $0.id == selectedInputDeviceID })?.name ?? "Input"
            let outName = outputDevices.first(where: { $0.id == selectedOutputDeviceID })?.name ?? "Output"
            statusMessage = "Live EQ: \(inName) → \(outName)"
        } catch {
            stopCaptureEngine()
            statusMessage = "Capture failed: \(error.localizedDescription)"
        }
    }

    private func stopCaptureEngine() {
        captureEngine?.inputNode.removeTap(onBus: 0)
        captureEngine?.stop()
        captureEngine = nil
        ringBuffer.reset()
    }

    private func stopAllPlayback() {
        stopCaptureEngine()
        playerNode.stop()
        isPlaying = false
    }

    // MARK: - 20-Band DSP Controls

    func updateParameters(
        bands: [MacEqBand],
        preamp: Double,
        bypassed: Bool,
        autoGain: Bool,
        limiter: Bool,
        masterVolume: Double
    ) {
        self.bands = bands
        self.preampDb = preamp
        self.bypassed = bypassed
        self.autoGainEnabled = autoGain
        self.limiterEnabled = limiter
        self.masterVolume = masterVolume
        applyBands(bands)
    }

    private func applyBands(_ bands: [MacEqBand]) {
        eqUnit.bypass = bypassed
        limiterUnit.bypass = !limiterEnabled

        for (i, band) in bands.prefix(eqUnit.bands.count).enumerated() {
            let p = eqUnit.bands[i]
            switch band.kind {
            case .lowShelf:
                p.filterType = .lowShelf
            case .peaking:
                p.filterType = .parametric
            case .highShelf:
                p.filterType = .highShelf
            }
            p.frequency = Float(band.frequency)
            let q = max(0.2, band.q)
            let bandwidthOctaves = 2.0 * asinh(1.0 / (2.0 * q)) / log(2.0)
            p.bandwidth = Float(max(0.05, min(5.0, bandwidthOctaves)))
            p.gain = bypassed ? 0 : Float(band.gain)
            p.bypass = false
        }

        var autoTrim = 0.0
        if autoGainEnabled && !bypassed {
            let maxBoost = bands.map(\.gain).max() ?? 0
            if maxBoost > 0 {
                autoTrim = -maxBoost * 0.72
            }
        }
        let totalDb = bypassed ? 0.0 : (preampDb + autoTrim)
        let preampLinear = pow(10.0, totalDb / 20.0)
        outputEngine.mainMixerNode.outputVolume = Float(max(0.0, min(2.5, preampLinear * masterVolume)))
    }

    // MARK: - Real-Time FFT Spectrum Analyzer

    private func processSpectrum(_ buffer: AVAudioPCMBuffer) {
        guard let fftSetup, let channelData = buffer.floatChannelData else { return }
        let frameCount = Int(buffer.frameLength)
        let n = min(frameCount, fftSize)
        if n < 256 { return }

        let ch0 = channelData[0]
        let ch1 = buffer.format.channelCount > 1 ? channelData[1] : ch0

        var peak: Float = 0
        var mono = [Float](repeating: 0, count: fftSize)
        for i in 0..<n {
            let l = ch0[i]
            let r = ch1[i]
            peak = max(peak, max(abs(l), abs(r)))
            mono[i] = 0.5 * (l + r)
        }

        vDSP_vmul(mono, 1, hannWindow, 1, &mono, 1, vDSP_Length(fftSize))

        let halfN = fftSize / 2
        for i in 0..<halfN {
            fftReal[i] = mono[2 * i]
            fftImag[i] = mono[2 * i + 1]
        }

        fftReal.withUnsafeMutableBufferPointer { rBuf in
            fftImag.withUnsafeMutableBufferPointer { iBuf in
                var split = DSPSplitComplex(realp: rBuf.baseAddress!, imagp: iBuf.baseAddress!)
                vDSP_fft_zrip(fftSetup, &split, 1, log2n, FFTDirection(FFT_FORWARD))
                vDSP_zvmags(&split, 1, &fftMags, 1, vDSP_Length(halfN))
            }
        }

        let sampleRate = Float(max(8000.0, buffer.format.sampleRate))
        let nyquist = sampleRate / 2.0

        var nextBins = [Float](repeating: 0, count: Self.spectrumBinCount)
        for i in 0..<Self.spectrumBinCount {
            let freq = logFreqs[i]
            let bin = max(1, min(halfN - 1, Int((freq / nyquist) * Float(halfN))))
            let raw = sqrt(max(0, fftMags[bin])) / 320.0
            let compressed = pow(min(1.0, raw), 0.65)
            let prev = smoothedBins[i]
            let coeff: Float = compressed > prev ? 0.52 : 0.22
            let val = prev + (compressed - prev) * coeff
            smoothedBins[i] = val
            nextBins[i] = val
        }

        let now = CFAbsoluteTimeGetCurrent()
        if peak > 0.002 {
            lastSignalTime = now
        }
        let isLive = (now - lastSignalTime) < 0.85
        let peakDbVal: Float = peak > 0.0001 ? max(-60, min(0, 20.0 * log10(peak))) : -60

        DispatchQueue.main.async {
            self.spectrumBins = nextBins
            self.peakDbfs = self.peakDbfs * 0.65 + peakDbVal * 0.35
            self.hasLiveSignal = isLive
        }
    }
}
