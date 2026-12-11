import Accelerate
import AppKit
import AudioToolbox
import AVFoundation
import CoreAudio
import CoreMedia
import Foundation
import MediaPlayer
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

    private func trimIfDriftedLocked() {
        let maxLatencyFrames = 12288
        let targetLatencyFrames = 2048
        if available > maxLatencyFrames {
            let drop = available - targetLatencyFrames
            readIndex = (readIndex + drop) % capacity
            available = targetLatencyFrames
        }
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
        trimIfDriftedLocked()
        os_unfair_lock_unlock(&lock)
    }

    func pushMono(ptr: UnsafePointer<Float>, count: Int) {
        os_unfair_lock_lock(&lock)
        for i in 0..<count {
            let s = ptr[i]
            left[writeIndex] = s
            right[writeIndex] = s
            writeIndex = (writeIndex + 1) % capacity
            if available < capacity {
                available += 1
            } else {
                readIndex = (readIndex + 1) % capacity
            }
        }
        trimIfDriftedLocked()
        os_unfair_lock_unlock(&lock)
    }

    func pushInterleaved(ptr: UnsafePointer<Float>, channels: Int, count: Int) {
        os_unfair_lock_lock(&lock)
        for i in 0..<count {
            let base = i * channels
            left[writeIndex] = ptr[base]
            right[writeIndex] = channels > 1 ? ptr[base + 1] : ptr[base]
            writeIndex = (writeIndex + 1) % capacity
            if available < capacity {
                available += 1
            } else {
                readIndex = (readIndex + 1) % capacity
            }
        }
        trimIfDriftedLocked()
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

private final class MonoSpectrumBuffer {
    private let capacity: Int
    private var samples: [Float]
    private var writeIndex = 0
    private var lock = os_unfair_lock_s()

    init(capacity: Int = 2048) {
        self.capacity = capacity
        self.samples = [Float](repeating: 0, count: capacity)
    }

    func reset() {
        os_unfair_lock_lock(&lock)
        for i in 0..<capacity { samples[i] = 0 }
        writeIndex = 0
        os_unfair_lock_unlock(&lock)
    }

    func pushStereo(left: UnsafePointer<Float>, right: UnsafePointer<Float>, count: Int) {
        os_unfair_lock_lock(&lock)
        for i in 0..<count {
            samples[writeIndex] = 0.5 * (left[i] + right[i])
            writeIndex = (writeIndex + 1) % capacity
        }
        os_unfair_lock_unlock(&lock)
    }

    func readLatest(into dest: inout [Float]) {
        os_unfair_lock_lock(&lock)
        let n = min(dest.count, capacity)
        var idx = (writeIndex - n + capacity) % capacity
        for i in 0..<n {
            dest[i] = samples[idx]
            idx = (idx + 1) % capacity
        }
        os_unfair_lock_unlock(&lock)
    }
}

final class MacEqEngine: NSObject, ObservableObject, AVCaptureAudioDataOutputSampleBufferDelegate {
    static let spectrumBinCount = 64

    @Published var inputDevices: [MacAudioDevice] = []
    @Published var outputDevices: [MacAudioDevice] = []
    @Published var selectedInputDeviceID: AudioDeviceID = 0
    @Published var selectedOutputDeviceID: AudioDeviceID = 0
    @Published var sourceMode: MacSourceMode = .localFile

    @Published var loadedFileName: String?
    @Published var isPlaying: Bool = false
    @Published var statusMessage: String = "Ready — Load lossless/FLAC tracks or switch to BlackHole 2ch"

    @Published var queue: [MacTrack] = []
    @Published var currentTrackIndex: Int = -1
    @Published var currentTime: Double = 0
    @Published var duration: Double = 0
    @Published var shuffle: Bool = false
    @Published var repeatMode: MacRepeatMode = .all
    @Published var sortByAlbum: Bool = true

    var currentTrack: MacTrack? {
        queue.indices.contains(currentTrackIndex) ? queue[currentTrackIndex] : nil
    }

    @Published var spectrumBins: [Float] = [Float](repeating: 0, count: spectrumBinCount)
    @Published var peakDbfs: Float = -60
    @Published var hasLiveSignal: Bool = false
    @Published var hardwareOutputVolume: Double = 1.0

    // Manual-rendering AVAudioEngine (immune to macOS default-device switches!)
    private var outputEngine = AVAudioEngine()
    private var playerNode = AVAudioPlayerNode()
    private var inputMixer = AVAudioMixerNode()
    private var liveSourceNode: AVAudioSourceNode?
    private var eqUnit = AVAudioUnitEQ(numberOfBands: 20)
    private var limiterUnit = AVAudioUnitEffect(
        audioComponentDescription: AudioComponentDescription(
            componentType: kAudioUnitType_Effect,
            componentSubType: kAudioUnitSubType_PeakLimiter,
            componentManufacturer: kAudioUnitManufacturer_Apple,
            componentFlags: 0,
            componentFlagsMask: 0
        )
    )
    private var manualRenderBlock: AVAudioEngineManualRenderingBlock?
    private var renderScratchBuffer: AVAudioPCMBuffer?

    // Direct CoreAudio Output IOProc bound to the user's selected physical headphones/speakers
    private var activeOutputDeviceID: AudioDeviceID = 0
    private var outputIOProcID: AudioDeviceIOProcID?
    private var isOutputRunning: Bool = false
    private var outputIsFloat: Bool = true
    private var outputBitsPerChannel: UInt32 = 32
    private var outputIsNonInterleaved: Bool = false

    // Primary TCC-friendly AVFoundation capture session (BlackHole 2ch / virtual & hardware inputs)
    private var captureSession: AVCaptureSession?
    private let captureQueue = DispatchQueue(label: "com.aethereq.capture", qos: .userInteractive)

    // Fallback CoreAudio input IOProc state
    private var activeCaptureDeviceID: AudioDeviceID = 0
    private var captureIOProcID: AudioDeviceIOProcID?
    private var captureIsNonInterleaved: Bool = false

    private var isCaptureActive: Bool = false
    private var previousSystemOutputID: AudioDeviceID = 0
    private var currentGraphSampleRate: Double = 48000

    private let ringBuffer = StereoRingBuffer()
    private let spectrumBuffer = MonoSpectrumBuffer(capacity: 2048)
    private var audioFile: AVAudioFile?
    private var seekOffsetFrames: AVAudioFramePosition = 0
    private var playbackEpoch: Int = 0
    private var lastSignalTime: CFAbsoluteTime = 0

    // FFT setup (2048-point real FFT via Accelerate)
    private let fftSize = 2048
    private let log2n: vDSP_Length = 11
    private let fftSetup: FFTSetup?
    private let hannWindow: [Float]
    private var fftReal: [Float]
    private var fftImag: [Float]
    private var fftMags: [Float]
    private var fftMonoScratch: [Float]
    private var smoothedBins = [Float](repeating: 0, count: spectrumBinCount)
    private let logFreqs: [Float]
    private var spectrumTimer: DispatchSourceTimer?
    private let spectrumQueue = DispatchQueue(label: "com.aethereq.spectrum", qos: .utility)

    private var bands: [MacEqBand] = MacEqBand.default20
    private var preampDb: Double = 0
    private var bypassed: Bool = false
    private var autoGainEnabled: Bool = false
    private var limiterEnabled: Bool = true
    private var masterVolume: Double = 1.0

    private let captureIOProc: AudioDeviceIOProc = { _, _, inInputData, _, _, _, inClientData in
        guard let inClientData else { return noErr }
        let engine = Unmanaged<MacEqEngine>.fromOpaque(inClientData).takeUnretainedValue()
        engine.handleCoreAudioInput(inInputData)
        return noErr
    }

    private let outputIOProc: AudioDeviceIOProc = { _, _, _, _, outOutputData, _, inClientData in
        guard let inClientData else { return noErr }
        let engine = Unmanaged<MacEqEngine>.fromOpaque(inClientData).takeUnretainedValue()
        return engine.handleCoreAudioOutput(outOutputData)
    }

    override init() {
        self.fftSetup = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2))
        var win = [Float](repeating: 0, count: fftSize)
        vDSP_hann_window(&win, vDSP_Length(fftSize), Int32(vDSP_HANN_NORM))
        self.hannWindow = win
        self.fftReal = [Float](repeating: 0, count: fftSize / 2)
        self.fftImag = [Float](repeating: 0, count: fftSize / 2)
        self.fftMags = [Float](repeating: 0, count: fftSize / 2)
        self.fftMonoScratch = [Float](repeating: 0, count: fftSize)

        let minLog = log10(25.0)
        let maxLog = log10(16000.0)
        self.logFreqs = (0..<Self.spectrumBinCount).map { i in
            Float(pow(10.0, minLog + (Double(i) / Double(Self.spectrumBinCount - 1)) * (maxLog - minLog)))
        }

        super.init()

        refreshDevicesSync()
        installDeviceChangeListener()
        setupOutputPipeline(for: selectedOutputDeviceID)
        applyBands(bands)
        setupRemoteCommands()
        startSpectrumTimer()
    }

    deinit {
        spectrumTimer?.cancel()
        stopOutputIO()
        stopCaptureEngine()
        restoreSystemOutputIfNeeded()
        outputEngine.stop()
        if let fftSetup {
            vDSP_destroy_fftsetup(fftSetup)
        }
    }

    // MARK: - CoreAudio Device Enumeration & System Routing

    func refreshDevices() {
        DispatchQueue.main.async {
            self.refreshDevicesSync()
        }
    }

    private func refreshDevicesSync() {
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

        self.inputDevices = inputs
        self.outputDevices = outputs

        // Prefer a real physical output device (headphones / speakers) so AetherEQ never feeds back into BlackHole
        let currentOutValid = outputs.first(where: { $0.id == self.selectedOutputDeviceID })
        if currentOutValid == nil || (self.sourceMode == .systemCapture && currentOutValid?.isBlackHoleOrVirtual == true) {
            let physicalDefault = outputs.first(where: { $0.id == defaultOut && !$0.isBlackHoleOrVirtual })?.id
            let firstPhysical = outputs.first(where: { !$0.isBlackHoleOrVirtual })?.id
            self.selectedOutputDeviceID = physicalDefault ?? firstPhysical ?? (defaultOut != 0 ? defaultOut : (outputs.first?.id ?? 0))
        }

        if self.selectedInputDeviceID == 0 || !inputs.contains(where: { $0.id == self.selectedInputDeviceID }) {
            self.selectedInputDeviceID = inputs.first(where: { $0.isBlackHoleOrVirtual })?.id ?? (inputs.first?.id ?? 0)
        }

        if let hwVol = readDeviceVolume(self.selectedOutputDeviceID) {
            self.hardwareOutputVolume = hwVol
        }
    }

    private func installDeviceChangeListener() {
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDevices,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &addr, DispatchQueue.main) { [weak self] _, _ in
            self?.refreshDevicesSync()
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

    @discardableResult
    private func setDefaultSystemOutputDevice(_ deviceID: AudioDeviceID) -> Bool {
        guard deviceID != 0 else { return false }
        var devID = deviceID
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        return AudioObjectSetPropertyData(
            AudioObjectID(kAudioObjectSystemObject),
            &addr,
            0,
            nil,
            UInt32(MemoryLayout<AudioDeviceID>.size),
            &devID
        ) == noErr
    }

    func restoreSystemOutputIfNeeded() {
        if previousSystemOutputID != 0 {
            _ = setDefaultSystemOutputDevice(previousSystemOutputID)
            previousSystemOutputID = 0
        }
    }

    func setHardwareOutputVolume(_ volume: Double) {
        let clamped = max(0.0, min(1.0, volume))
        hardwareOutputVolume = clamped
        guard selectedOutputDeviceID != 0 else { return }
        applyDeviceVolume(selectedOutputDeviceID, volume: Float32(clamped))
    }

    private func readDeviceVolume(_ deviceID: AudioDeviceID) -> Double? {
        guard deviceID != 0 else { return nil }
        var vol: Float32 = 1.0
        var size = UInt32(MemoryLayout<Float32>.size)
        var virtualAddr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwareServiceDeviceProperty_VirtualMainVolume,
            mScope: kAudioDevicePropertyScopeOutput,
            mElement: kAudioObjectPropertyElementMain
        )
        if AudioObjectHasProperty(deviceID, &virtualAddr),
           AudioObjectGetPropertyData(deviceID, &virtualAddr, 0, nil, &size, &vol) == noErr {
            return Double(vol)
        }
        var scalarAddr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyVolumeScalar,
            mScope: kAudioDevicePropertyScopeOutput,
            mElement: 1
        )
        if AudioObjectHasProperty(deviceID, &scalarAddr),
           AudioObjectGetPropertyData(deviceID, &scalarAddr, 0, nil, &size, &vol) == noErr {
            return Double(vol)
        }
        return nil
    }

    private func applyDeviceVolume(_ deviceID: AudioDeviceID, volume: Float32, scope: AudioObjectPropertyScope = kAudioDevicePropertyScopeOutput) {
        guard deviceID != 0 else { return }
        var unmute: UInt32 = volume > 0.001 ? 0 : 1
        let muteSize = UInt32(MemoryLayout<UInt32>.size)
        for element: UInt32 in [kAudioObjectPropertyElementMain, 1, 2] {
            var muteAddr = AudioObjectPropertyAddress(
                mSelector: kAudioDevicePropertyMute,
                mScope: scope,
                mElement: element
            )
            var settable: DarwinBoolean = false
            if AudioObjectHasProperty(deviceID, &muteAddr),
               AudioObjectIsPropertySettable(deviceID, &muteAddr, &settable) == noErr,
               settable.boolValue {
                _ = AudioObjectSetPropertyData(deviceID, &muteAddr, 0, nil, muteSize, &unmute)
            }
        }

        var v = max(0.0, min(1.0, volume))
        let volSize = UInt32(MemoryLayout<Float32>.size)

        if scope == kAudioDevicePropertyScopeOutput {
            var virtualAddr = AudioObjectPropertyAddress(
                mSelector: kAudioHardwareServiceDeviceProperty_VirtualMainVolume,
                mScope: scope,
                mElement: kAudioObjectPropertyElementMain
            )
            var settable: DarwinBoolean = false
            if AudioObjectHasProperty(deviceID, &virtualAddr),
               AudioObjectIsPropertySettable(deviceID, &virtualAddr, &settable) == noErr,
               settable.boolValue {
                _ = AudioObjectSetPropertyData(deviceID, &virtualAddr, 0, nil, volSize, &v)
            }
        }

        for element: UInt32 in [kAudioObjectPropertyElementMain, 1, 2] {
            var scalarAddr = AudioObjectPropertyAddress(
                mSelector: kAudioDevicePropertyVolumeScalar,
                mScope: scope,
                mElement: element
            )
            var settable: DarwinBoolean = false
            if AudioObjectHasProperty(deviceID, &scalarAddr),
               AudioObjectIsPropertySettable(deviceID, &scalarAddr, &settable) == noErr,
               settable.boolValue {
                _ = AudioObjectSetPropertyData(deviceID, &scalarAddr, 0, nil, volSize, &v)
            }
        }
    }

    private func ensureBlackHoleUnityGain(inputID: AudioDeviceID, outputID: AudioDeviceID) {
        applyDeviceVolume(inputID, volume: 1.0, scope: kAudioDevicePropertyScopeInput)
        applyDeviceVolume(inputID, volume: 1.0, scope: kAudioDevicePropertyScopeOutput)
        if outputID != 0 {
            applyDeviceVolume(outputID, volume: 1.0, scope: kAudioDevicePropertyScopeOutput)
        }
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

    private func deviceUID(_ deviceID: AudioDeviceID) -> String? {
        guard deviceID != 0 else { return nil }
        var uid: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyDeviceUID,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        let status = AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, &uid)
        if status == noErr, let str = uid?.takeRetainedValue() {
            return str as String
        }
        return nil
    }

    private func deviceNominalSampleRate(_ deviceID: AudioDeviceID) -> Double? {
        guard deviceID != 0 else { return nil }
        var rate: Float64 = 0
        var size = UInt32(MemoryLayout<Float64>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyNominalSampleRate,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        guard AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, &rate) == noErr, rate > 0 else {
            return nil
        }
        return rate
    }

    private func streamFormat(_ deviceID: AudioDeviceID, scope: AudioObjectPropertyScope) -> AudioStreamBasicDescription? {
        guard deviceID != 0 else { return nil }
        var asbd = AudioStreamBasicDescription()
        var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyStreamFormat,
            mScope: scope,
            mElement: kAudioObjectPropertyElementMain
        )
        guard AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, &asbd) == noErr else {
            return nil
        }
        return asbd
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

    // MARK: - Manual-Rendering DSP Graph + Direct CoreAudio Output

    private func setupOutputPipeline(for deviceID: AudioDeviceID) {
        stopOutputIO()
        outputEngine.stop()
        manualRenderBlock = nil

        let outASBD = streamFormat(deviceID, scope: kAudioDevicePropertyScopeOutput)
        let targetRate = (outASBD?.mSampleRate ?? 0) > 0
            ? outASBD!.mSampleRate
            : (deviceNominalSampleRate(deviceID) ?? 48000)

        if let asbd = outASBD {
            outputIsFloat = (asbd.mFormatFlags & kAudioFormatFlagIsFloat) != 0
            outputBitsPerChannel = asbd.mBitsPerChannel > 0 ? asbd.mBitsPerChannel : 32
            outputIsNonInterleaved = (asbd.mFormatFlags & kAudioFormatFlagIsNonInterleaved) != 0
        } else {
            outputIsFloat = true
            outputBitsPerChannel = 32
            outputIsNonInterleaved = false
        }

        currentGraphSampleRate = targetRate

        let engine = AVAudioEngine()
        let pNode = AVAudioPlayerNode()
        let mixer = AVAudioMixerNode()
        let eq = AVAudioUnitEQ(numberOfBands: 20)
        let limiter = AVAudioUnitEffect(
            audioComponentDescription: AudioComponentDescription(
                componentType: kAudioUnitType_Effect,
                componentSubType: kAudioUnitSubType_PeakLimiter,
                componentManufacturer: kAudioUnitManufacturer_Apple,
                componentFlags: 0,
                componentFlagsMask: 0
            )
        )

        let stereoFormat = AVAudioFormat(standardFormatWithSampleRate: targetRate, channels: 2)!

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

        engine.attach(pNode)
        engine.attach(source)
        engine.attach(mixer)
        engine.attach(eq)
        engine.attach(limiter)

        let fileFormat = audioFile?.processingFormat ?? stereoFormat
        engine.connect(pNode, to: mixer, format: fileFormat)
        engine.connect(source, to: mixer, format: stereoFormat)
        engine.connect(mixer, to: eq, format: stereoFormat)
        engine.connect(eq, to: limiter, format: stereoFormat)
        engine.connect(limiter, to: engine.mainMixerNode, format: stereoFormat)

        do {
            try engine.enableManualRenderingMode(.realtime, format: stereoFormat, maximumFrameCount: 4096)
            engine.prepare()
            try engine.start()

            self.outputEngine = engine
            self.playerNode = pNode
            self.inputMixer = mixer
            self.liveSourceNode = source
            self.eqUnit = eq
            self.limiterUnit = limiter
            self.manualRenderBlock = engine.manualRenderingBlock
            self.renderScratchBuffer = AVAudioPCMBuffer(pcmFormat: stereoFormat, frameCapacity: 4096)
        } catch {
            DispatchQueue.main.async {
                self.statusMessage = "Audio DSP engine error: \(error.localizedDescription)"
            }
        }
    }

    @discardableResult
    private func startOutputIO(on deviceID: AudioDeviceID) -> Bool {
        guard deviceID != 0 else { return false }
        if isOutputRunning && activeOutputDeviceID == deviceID {
            return true
        }
        stopOutputIO()

        var procID: AudioDeviceIOProcID?
        let clientPtr = Unmanaged.passUnretained(self).toOpaque()
        let createErr = AudioDeviceCreateIOProcID(deviceID, outputIOProc, clientPtr, &procID)
        guard createErr == noErr, let validProc = procID else {
            statusMessage = "Failed opening output device (err \(createErr))"
            return false
        }

        activeOutputDeviceID = deviceID
        outputIOProcID = validProc
        isOutputRunning = true

        let startErr = AudioDeviceStart(deviceID, validProc)
        guard startErr == noErr else {
            stopOutputIO()
            statusMessage = "Failed starting output device (err \(startErr))"
            return false
        }
        return true
    }

    private func stopOutputIO() {
        isOutputRunning = false
        if let procID = outputIOProcID, activeOutputDeviceID != 0 {
            AudioDeviceStop(activeOutputDeviceID, procID)
            AudioDeviceDestroyIOProcID(activeOutputDeviceID, procID)
        }
        outputIOProcID = nil
        activeOutputDeviceID = 0
        spectrumBuffer.reset()
    }

    private func handleCoreAudioOutput(_ outputData: UnsafeMutablePointer<AudioBufferList>) -> OSStatus {
        let outABL = UnsafeMutableAudioBufferListPointer(outputData)
        guard outABL.count > 0, let firstBuf = outABL.first, firstBuf.mData != nil else {
            return noErr
        }

        let bufChannels = max(1, Int(firstBuf.mNumberChannels))
        let bytesPerSample = max(1, Int(outputBitsPerChannel) / 8)
        let frames = min(4096, Int(firstBuf.mDataByteSize) / (bytesPerSample * bufChannels))
        guard frames > 0 else { return noErr }

        guard isOutputRunning,
              let renderBlock = manualRenderBlock,
              let scratch = renderScratchBuffer else {
            zeroOutputBuffers(outABL)
            return noErr
        }

        scratch.frameLength = AVAudioFrameCount(frames)
        var renderErr: OSStatus = noErr
        let renderStatus = renderBlock(AVAudioFrameCount(frames), scratch.mutableAudioBufferList, &renderErr)

        guard renderStatus == .success, let chData = scratch.floatChannelData else {
            zeroOutputBuffers(outABL)
            return noErr
        }

        let left = chData[0]
        let right = scratch.format.channelCount > 1 ? chData[1] : chData[0]

        spectrumBuffer.pushStereo(left: left, right: right, count: frames)

        if outputIsFloat && outputBitsPerChannel == 32 {
            if outputIsNonInterleaved || outABL.count >= 2 {
                if let dstL = outABL[0].mData?.assumingMemoryBound(to: Float.self) {
                    memcpy(dstL, left, frames * MemoryLayout<Float>.size)
                }
                if outABL.count >= 2, let dstR = outABL[1].mData?.assumingMemoryBound(to: Float.self) {
                    memcpy(dstR, right, frames * MemoryLayout<Float>.size)
                }
            } else if let dst = outABL[0].mData?.assumingMemoryBound(to: Float.self) {
                for i in 0..<frames {
                    let base = i * bufChannels
                    dst[base] = left[i]
                    if bufChannels > 1 { dst[base + 1] = right[i] }
                    if bufChannels > 2 {
                        for c in 2..<bufChannels { dst[base + c] = 0 }
                    }
                }
            }
        } else if !outputIsFloat && outputBitsPerChannel == 16 {
            if let dst = outABL[0].mData?.assumingMemoryBound(to: Int16.self) {
                let scale: Float = 32767.0
                for i in 0..<frames {
                    let base = i * bufChannels
                    let lVal = max(-1.0, min(1.0, left[i])) * scale
                    let rVal = max(-1.0, min(1.0, right[i])) * scale
                    dst[base] = Int16(lVal)
                    if bufChannels > 1 { dst[base + 1] = Int16(rVal) }
                }
            }
        } else {
            zeroOutputBuffers(outABL)
        }

        return noErr
    }

    private func zeroOutputBuffers(_ abl: UnsafeMutableAudioBufferListPointer) {
        for i in 0..<abl.count {
            if let ptr = abl[i].mData {
                memset(ptr, 0, Int(abl[i].mDataByteSize))
            }
        }
    }

    func selectOutputDevice(_ deviceID: AudioDeviceID) {
        selectedOutputDeviceID = deviceID
        let wasCapturing = (sourceMode == .systemCapture && isPlaying)
        let wasPlayingFile = (sourceMode == .localFile && isPlaying)
        let resumeTime = currentTime

        if wasPlayingFile {
            playbackEpoch += 1
            playerNode.stop()
        }
        if wasCapturing {
            stopCaptureEngine()
        }

        setupOutputPipeline(for: deviceID)
        applyBands(bands)

        if wasPlayingFile, let file = audioFile {
            let resumeFrame = AVAudioFramePosition(max(0, resumeTime) * file.fileFormat.sampleRate)
            scheduleFileSegment(atFrame: resumeFrame)
            playerNode.play()
            if startOutputIO(on: deviceID) {
                isPlaying = true
                updateNowPlayingInfo()
            }
        } else if wasCapturing {
            startSystemCapture()
        }
    }

    // MARK: - Playback, Lossless Queue & BlackHole Capture

    func addAudioFiles(urls: [URL], playFirstAdded: Bool = true) {
        var collected: [URL] = []
        let fm = FileManager.default
        for url in urls {
            var isDir: ObjCBool = false
            if fm.fileExists(atPath: url.path, isDirectory: &isDir), isDir.boolValue {
                if let enumerator = fm.enumerator(
                    at: url,
                    includingPropertiesForKeys: [.isRegularFileKey],
                    options: [.skipsHiddenFiles]
                ) {
                    var folderFiles: [URL] = []
                    for case let child as URL in enumerator {
                        if MacMetadataLoader.supportedExtensions.contains(child.pathExtension.lowercased()) {
                            folderFiles.append(child)
                        }
                    }
                    folderFiles.sort { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
                    collected.append(contentsOf: folderFiles)
                }
            } else if MacMetadataLoader.supportedExtensions.contains(url.pathExtension.lowercased()) {
                collected.append(url)
            }
        }

        guard !collected.isEmpty else {
            statusMessage = "No supported FLAC, ALAC, WAV, AIFF, or MP3 files found"
            return
        }

        statusMessage = "Loading \(collected.count) audio track\(collected.count == 1 ? "" : "s")…"

        Task {
            var loaded: [MacTrack] = []
            for fileUrl in collected {
                let track = await MacMetadataLoader.loadTrack(from: fileUrl)
                loaded.append(track)
            }
            guard !loaded.isEmpty else { return }

            await MainActor.run {
                let existingUrls = Set(self.queue.map(\.url))
                let uniqueNew = loaded.filter { !existingUrls.contains($0.url) }
                self.queue.append(contentsOf: uniqueNew)

                if self.sortByAlbum {
                    self.sortQueueByAlbum()
                }

                if playFirstAdded || self.currentTrackIndex < 0 {
                    let targetUrl = uniqueNew.first?.url ?? loaded[0].url
                    if let matchIdx = self.queue.firstIndex(where: { $0.url == targetUrl }) {
                        self.playTrackAt(matchIdx)
                    }
                } else {
                    self.statusMessage = "Added \(uniqueNew.count) track\(uniqueNew.count == 1 ? "" : "s") to queue"
                }
            }
        }
    }

    func toggleSortByAlbum() {
        sortByAlbum.toggle()
        if sortByAlbum {
            sortQueueByAlbum()
        }
    }

    func sortQueueByAlbum() {
        guard queue.count > 1 else { return }
        let activeId = currentTrack?.id
        queue.sort { lhs, rhs in
            let lLib = lhs.album.caseInsensitiveCompare("Local Library") == .orderedSame
            let rLib = rhs.album.caseInsensitiveCompare("Local Library") == .orderedSame
            if lLib != rLib { return !lLib }
            let albCmp = lhs.album.localizedStandardCompare(rhs.album)
            if albCmp != .orderedSame { return albCmp == .orderedAscending }
            let lNum = lhs.trackNumber > 0 ? lhs.trackNumber : 9999
            let rNum = rhs.trackNumber > 0 ? rhs.trackNumber : 9999
            if lNum != rNum { return lNum < rNum }
            return lhs.title.localizedStandardCompare(rhs.title) == .orderedAscending
        }
        if let activeId, let newIdx = queue.firstIndex(where: { $0.id == activeId }) {
            currentTrackIndex = newIdx
        }
    }

    func loadLocalFile(url: URL) {
        addAudioFiles(urls: [url], playFirstAdded: true)
    }

    func playTrackAt(_ index: Int) {
        guard queue.indices.contains(index) else { return }
        stopAllPlayback()
        restoreSystemOutputIfNeeded()
        sourceMode = .localFile
        currentTrackIndex = index
        let track = queue[index]

        do {
            let file = try AVAudioFile(forReading: track.url)
            audioFile = file
            loadedFileName = track.title
            let rate = max(8000.0, file.fileFormat.sampleRate)
            let fileDuration = Double(file.length) / rate
            duration = fileDuration > 0 ? fileDuration : track.duration
            currentTime = 0
            seekOffsetFrames = 0

            setupOutputPipeline(for: selectedOutputDeviceID)
            applyBands(bands)
            scheduleFileSegment(atFrame: 0)
            playerNode.play()
            if startOutputIO(on: selectedOutputDeviceID) {
                isPlaying = true
                statusMessage = "Playing \(track.title) · \(track.specLine)"
                updateNowPlayingInfo()
            }
        } catch {
            statusMessage = "Could not play \(track.fileName): \(error.localizedDescription)"
        }
    }

    func removeTrack(id: UUID) {
        guard let idx = queue.firstIndex(where: { $0.id == id }) else { return }
        let removingCurrent = (idx == currentTrackIndex)
        queue.remove(at: idx)

        if queue.isEmpty {
            if sourceMode == .localFile {
                stopAllPlayback()
                audioFile = nil
            }
            currentTrackIndex = -1
            loadedFileName = nil
            currentTime = 0
            duration = 0
            updateNowPlayingInfo()
            return
        }

        if removingCurrent {
            let nextIdx = min(idx, queue.count - 1)
            if sourceMode == .localFile && isPlaying {
                playTrackAt(nextIdx)
            } else {
                currentTrackIndex = nextIdx
                loadedFileName = queue[nextIdx].title
                duration = queue[nextIdx].duration
                currentTime = 0
                audioFile = try? AVAudioFile(forReading: queue[nextIdx].url)
                updateNowPlayingInfo()
            }
        } else if idx < currentTrackIndex {
            currentTrackIndex -= 1
        }
    }

    func clearQueue() {
        if sourceMode == .localFile {
            stopAllPlayback()
            audioFile = nil
        }
        queue.removeAll()
        currentTrackIndex = -1
        loadedFileName = nil
        currentTime = 0
        duration = 0
        if sourceMode == .localFile {
            statusMessage = "Queue cleared — Drop FLAC, WAV, ALAC, or MP3 files"
        }
        updateNowPlayingInfo()
    }

    func toggleShuffle() {
        shuffle.toggle()
    }

    func cycleRepeat() {
        switch repeatMode {
        case .all: repeatMode = .one
        case .one: repeatMode = .off
        case .off: repeatMode = .all
        }
    }

    func nextTrack() {
        guard !queue.isEmpty else { return }
        if shuffle && queue.count > 1 {
            var candidates = Array(0..<queue.count)
            candidates.removeAll { $0 == currentTrackIndex }
            if let randomIdx = candidates.randomElement() {
                playTrackAt(randomIdx)
                return
            }
        }
        let nextIdx = currentTrackIndex >= 0 ? (currentTrackIndex + 1) % queue.count : 0
        playTrackAt(nextIdx)
    }

    func prevTrack() {
        guard !queue.isEmpty else { return }
        if sourceMode == .localFile && currentTime > 3.0 {
            seek(to: 0)
            return
        }
        let prevIdx = currentTrackIndex > 0 ? currentTrackIndex - 1 : (queue.count - 1)
        playTrackAt(prevIdx)
    }

    func seek(to seconds: Double) {
        guard sourceMode == .localFile, let file = audioFile, duration > 0 else { return }
        let clampedTime = max(0, min(max(0, duration - 0.1), seconds))
        let targetFrame = AVAudioFramePosition(clampedTime * file.fileFormat.sampleRate)
        let wasPlaying = isPlaying

        scheduleFileSegment(atFrame: targetFrame)
        currentTime = clampedTime

        if wasPlaying {
            if !outputEngine.isRunning {
                try? outputEngine.start()
            }
            playerNode.play()
            if startOutputIO(on: selectedOutputDeviceID) {
                isPlaying = true
            }
        }
        updateNowPlayingInfo()
    }

    private func handleLocalTrackFinished() {
        guard sourceMode == .localFile, !queue.isEmpty else { return }
        if repeatMode == .one && queue.indices.contains(currentTrackIndex) {
            playTrackAt(currentTrackIndex)
            return
        }
        if shuffle && queue.count > 1 {
            var candidates = Array(0..<queue.count)
            candidates.removeAll { $0 == currentTrackIndex }
            if let randomIdx = candidates.randomElement() {
                playTrackAt(randomIdx)
                return
            }
        }
        if currentTrackIndex + 1 < queue.count {
            playTrackAt(currentTrackIndex + 1)
        } else if repeatMode == .all {
            playTrackAt(0)
        } else {
            stopAllPlayback()
            currentTime = 0
            statusMessage = "Queue finished"
            updateNowPlayingInfo()
        }
    }

    private func scheduleFileSegment(atFrame startFrame: AVAudioFramePosition) {
        guard let file = audioFile else { return }
        playbackEpoch += 1
        let expectedEpoch = playbackEpoch
        let total = max(1, file.length)
        let clampedStart = max(0, min(total - 1, startFrame))
        let remaining = max(1, min(AVAudioFramePosition(UInt32.max), total - clampedStart))
        seekOffsetFrames = clampedStart

        playerNode.stop()
        playerNode.scheduleSegment(
            file,
            startingFrame: clampedStart,
            frameCount: AVAudioFrameCount(remaining),
            at: nil,
            completionCallbackType: .dataPlayedBack
        ) { [weak self] _ in
            DispatchQueue.main.async {
                guard let self,
                      self.playbackEpoch == expectedEpoch,
                      self.sourceMode == .localFile,
                      self.isPlaying else { return }
                self.handleLocalTrackFinished()
            }
        }
    }

    func togglePlayPause() {
        if sourceMode == .systemCapture {
            if isPlaying {
                stopAllPlayback()
                restoreSystemOutputIfNeeded()
                statusMessage = "System EQ paused (Mac audio restored)"
                updateNowPlayingInfo()
            } else {
                startSystemCapture()
            }
        } else {
            if audioFile == nil {
                if !queue.isEmpty {
                    playTrackAt(max(0, currentTrackIndex))
                } else {
                    statusMessage = "Add FLAC/WAV/MP3 songs or switch to System Audio"
                }
                return
            }
            if isPlaying {
                playbackEpoch += 1
                playerNode.pause()
                stopOutputIO()
                isPlaying = false
                statusMessage = "Paused · \(currentTrack?.title ?? loadedFileName ?? "Audio")"
                updateNowPlayingInfo()
            } else {
                if !outputEngine.isRunning {
                    try? outputEngine.start()
                }
                if seekOffsetFrames >= totalOrZeroFrames() {
                    scheduleFileSegment(atFrame: 0)
                }
                playerNode.play()
                if startOutputIO(on: selectedOutputDeviceID) {
                    isPlaying = true
                    if let track = currentTrack {
                        statusMessage = "Playing \(track.title) · \(track.specLine)"
                    } else {
                        statusMessage = "Playing \(loadedFileName ?? "Audio")"
                    }
                    updateNowPlayingInfo()
                }
            }
        }
    }

    private func totalOrZeroFrames() -> AVAudioFramePosition {
        audioFile?.length ?? 0
    }

    func switchSourceMode(_ mode: MacSourceMode) {
        stopAllPlayback()
        sourceMode = mode
        if mode == .systemCapture {
            startSystemCapture()
            updateNowPlayingInfo()
        } else {
            restoreSystemOutputIfNeeded()
            if let track = currentTrack {
                statusMessage = "Ready: \(track.title) · \(track.specLine)"
            } else if let name = loadedFileName {
                statusMessage = "Ready: \(name)"
            } else {
                statusMessage = "Add FLAC, ALAC, WAV, or MP3 songs to play"
            }
            updateNowPlayingInfo()
        }
    }

    // MARK: - macOS Now Playing & Media Keys

    private func setupRemoteCommands() {
        let center = MPRemoteCommandCenter.shared()
        center.playCommand.isEnabled = true
        center.playCommand.addTarget { [weak self] _ in
            DispatchQueue.main.async {
                guard let self, !self.isPlaying else { return }
                self.togglePlayPause()
            }
            return .success
        }
        center.pauseCommand.isEnabled = true
        center.pauseCommand.addTarget { [weak self] _ in
            DispatchQueue.main.async {
                guard let self, self.isPlaying else { return }
                self.togglePlayPause()
            }
            return .success
        }
        center.togglePlayPauseCommand.isEnabled = true
        center.togglePlayPauseCommand.addTarget { [weak self] _ in
            DispatchQueue.main.async {
                self?.togglePlayPause()
            }
            return .success
        }
        center.nextTrackCommand.isEnabled = true
        center.nextTrackCommand.addTarget { [weak self] _ in
            DispatchQueue.main.async {
                self?.nextTrack()
            }
            return .success
        }
        center.previousTrackCommand.isEnabled = true
        center.previousTrackCommand.addTarget { [weak self] _ in
            DispatchQueue.main.async {
                self?.prevTrack()
            }
            return .success
        }
        center.changePlaybackPositionCommand.isEnabled = true
        center.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let posEvent = event as? MPChangePlaybackPositionCommandEvent else {
                return .commandFailed
            }
            DispatchQueue.main.async {
                self?.seek(to: posEvent.positionTime)
            }
            return .success
        }
    }

    private func updateNowPlayingInfo() {
        let infoCenter = MPNowPlayingInfoCenter.default()
        guard sourceMode == .localFile, let track = currentTrack else {
            infoCenter.nowPlayingInfo = nil
            infoCenter.playbackState = isPlaying ? .playing : .paused
            return
        }

        var info: [String: Any] = [
            MPMediaItemPropertyTitle: track.title,
            MPMediaItemPropertyArtist: track.artist,
            MPMediaItemPropertyAlbumTitle: track.album,
            MPMediaItemPropertyPlaybackDuration: duration > 0 ? duration : track.duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: currentTime,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0
        ]
        if let artwork = track.artwork, artwork.size.width > 0, artwork.size.height > 0 {
            let size = artwork.size
            info[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: size) { _ in artwork }
        }
        infoCenter.nowPlayingInfo = info
        infoCenter.playbackState = isPlaying ? .playing : .paused
    }

    func startSystemCapture() {
        stopAllPlayback()
        sourceMode = .systemCapture
        refreshDevicesSync()

        guard selectedInputDeviceID != 0 else {
            statusMessage = "No input device found (install BlackHole 2ch for Spotify/YouTube)"
            return
        }

        // Ensure Output is a real physical device (never BlackHole itself!)
        if let selectedOut = outputDevices.first(where: { $0.id == selectedOutputDeviceID }),
           selectedOut.isBlackHoleOrVirtual || selectedOut.id == selectedInputDeviceID {
            if let realOut = outputDevices.first(where: { !$0.isBlackHoleOrVirtual && $0.id != selectedInputDeviceID }) {
                selectedOutputDeviceID = realOut.id
            }
        }

        if selectedInputDeviceID == selectedOutputDeviceID {
            statusMessage = "Pick different In (BlackHole 2ch) and Out (Headphones / Speakers)"
            return
        }

        let authStatus = AVCaptureDevice.authorizationStatus(for: .audio)
        switch authStatus {
        case .authorized:
            beginCapturePipeline()
        case .notDetermined:
            statusMessage = "Click Allow so AetherEQ can capture audio from BlackHole 2ch…"
            AVCaptureDevice.requestAccess(for: .audio) { [weak self] granted in
                DispatchQueue.main.async {
                    guard let self else { return }
                    if granted {
                        self.beginCapturePipeline()
                    } else {
                        self.statusMessage = "Audio Input permission denied — allow AetherEQ in System Settings → Privacy & Security → Microphone"
                    }
                }
            }
        default:
            statusMessage = "Allow AetherEQ in System Settings → Privacy & Security → Microphone"
        }
    }

    private func resolveCaptureDevice(for audioDeviceID: AudioDeviceID, name: String) -> AVCaptureDevice? {
        if let uid = deviceUID(audioDeviceID), let exact = AVCaptureDevice(uniqueID: uid) {
            return exact
        }
        if #available(macOS 14.0, *) {
            let discovery = AVCaptureDevice.DiscoverySession(
                deviceTypes: [.microphone, .external],
                mediaType: .audio,
                position: .unspecified
            )
            if let match = discovery.devices.first(where: { $0.localizedName == name || $0.localizedName.contains("BlackHole") }) {
                return match
            }
        } else {
            let discovery = AVCaptureDevice.DiscoverySession(
                deviceTypes: [.builtInMicrophone, .externalUnknown],
                mediaType: .audio,
                position: .unspecified
            )
            if let match = discovery.devices.first(where: { $0.localizedName == name || $0.localizedName.contains("BlackHole") }) {
                return match
            }
        }
        return nil
    }

    private func beginCapturePipeline() {
        ringBuffer.reset()

        // Step 1: Rebuild manual-rendering DSP graph at the hardware output device's exact sample rate
        // and start direct CoreAudio output on the user's headphones/speakers.
        setupOutputPipeline(for: selectedOutputDeviceID)
        applyBands(bands)
        guard startOutputIO(on: selectedOutputDeviceID) else { return }

        // Step 2: Force BlackHole 2ch to 100% unity gain (so macOS doesn't attenuate incoming audio)
        // and switch macOS System Default Output to BlackHole 2ch (remembering headphones to restore later).
        if let inputDev = inputDevices.first(where: { $0.id == selectedInputDeviceID }),
           inputDev.isBlackHoleOrVirtual,
           let matchingOut = outputDevices.first(where: { $0.name == inputDev.name }) {
            ensureBlackHoleUnityGain(inputID: inputDev.id, outputID: matchingOut.id)
            let currentSysOut = defaultDeviceID(selector: kAudioHardwarePropertyDefaultOutputDevice)
            if currentSysOut != matchingOut.id {
                if previousSystemOutputID == 0,
                   let sysOutObj = outputDevices.first(where: { $0.id == currentSysOut }),
                   !sysOutObj.isBlackHoleOrVirtual {
                    previousSystemOutputID = currentSysOut
                } else if previousSystemOutputID == 0,
                          let fallbackReal = outputDevices.first(where: { !$0.isBlackHoleOrVirtual }) {
                    previousSystemOutputID = fallbackReal.id
                }
                _ = setDefaultSystemOutputDevice(matchingOut.id)
            }
            ensureBlackHoleUnityGain(inputID: inputDev.id, outputID: matchingOut.id)
        }

        if let hwVol = readDeviceVolume(selectedOutputDeviceID) {
            hardwareOutputVolume = hwVol
        }

        let inName = inputDevices.first(where: { $0.id == selectedInputDeviceID })?.name ?? deviceName(selectedInputDeviceID)
        let outName = outputDevices.first(where: { $0.id == selectedOutputDeviceID })?.name ?? "Output"

        // Step 3: Capture via AVFoundation AVCaptureSession converted directly to currentGraphSampleRate
        if let captureDevice = resolveCaptureDevice(for: selectedInputDeviceID, name: inName) {
            do {
                let session = AVCaptureSession()
                session.beginConfiguration()
                let devInput = try AVCaptureDeviceInput(device: captureDevice)
                guard session.canAddInput(devInput) else {
                    throw NSError(domain: "AetherEQ", code: -1, userInfo: [NSLocalizedDescriptionKey: "Cannot attach \(inName) input"])
                }
                session.addInput(devInput)

                let audioOutput = AVCaptureAudioDataOutput()
                audioOutput.audioSettings = [
                    AVFormatIDKey: kAudioFormatLinearPCM,
                    AVSampleRateKey: currentGraphSampleRate,
                    AVNumberOfChannelsKey: 2,
                    AVLinearPCMBitDepthKey: 32,
                    AVLinearPCMIsFloatKey: true,
                    AVLinearPCMIsNonInterleaved: false,
                    AVLinearPCMIsBigEndianKey: false,
                ]
                audioOutput.setSampleBufferDelegate(self, queue: captureQueue)
                guard session.canAddOutput(audioOutput) else {
                    throw NSError(domain: "AetherEQ", code: -2, userInfo: [NSLocalizedDescriptionKey: "Cannot attach audio output tap"])
                }
                session.addOutput(audioOutput)
                session.commitConfiguration()

                self.captureSession = session
                self.isCaptureActive = true
                self.isPlaying = true

                captureQueue.async {
                    session.startRunning()
                }

                statusMessage = "Live EQ: \(inName) → \(outName)"
                return
            } catch {
                captureSession = nil
                isCaptureActive = false
            }
        }

        // Step 4: Fallback direct CoreAudio input IOProc
        let inASBD = streamFormat(selectedInputDeviceID, scope: kAudioDevicePropertyScopeInput)
        if let flags = inASBD?.mFormatFlags {
            captureIsNonInterleaved = (flags & kAudioFormatFlagIsNonInterleaved) != 0
        } else {
            captureIsNonInterleaved = false
        }

        var procID: AudioDeviceIOProcID?
        let clientPtr = Unmanaged.passUnretained(self).toOpaque()
        let createErr = AudioDeviceCreateIOProcID(selectedInputDeviceID, captureIOProc, clientPtr, &procID)
        guard createErr == noErr, let validProcID = procID else {
            stopOutputIO()
            restoreSystemOutputIfNeeded()
            statusMessage = "Failed opening \(inName) (err \(createErr))"
            return
        }

        activeCaptureDeviceID = selectedInputDeviceID
        captureIOProcID = validProcID
        isCaptureActive = true

        let startErr = AudioDeviceStart(selectedInputDeviceID, validProcID)
        guard startErr == noErr else {
            stopCaptureEngine()
            stopOutputIO()
            restoreSystemOutputIfNeeded()
            statusMessage = "Failed starting capture on \(inName) (err \(startErr))"
            return
        }

        isPlaying = true
        statusMessage = "Live EQ: \(inName) → \(outName)"
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard isCaptureActive else { return }

        var blockBuffer: CMBlockBuffer?
        var audioBufferList = AudioBufferList(
            mNumberBuffers: 1,
            mBuffers: AudioBuffer(mNumberChannels: 2, mDataByteSize: 0, mData: nil)
        )
        let status = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(
            sampleBuffer,
            bufferListSizeNeededOut: nil,
            bufferListOut: &audioBufferList,
            bufferListSize: MemoryLayout<AudioBufferList>.size,
            blockBufferAllocator: nil,
            blockBufferMemoryAllocator: nil,
            flags: kCMSampleBufferFlag_AudioBufferList_Assure16ByteAlignment,
            blockBufferOut: &blockBuffer
        )
        guard status == noErr else { return }

        let buf = audioBufferList.mBuffers
        guard let mData = buf.mData else { return }
        let ptr = mData.assumingMemoryBound(to: Float.self)
        let ch = max(1, Int(buf.mNumberChannels))
        let totalFloats = Int(buf.mDataByteSize) / MemoryLayout<Float>.size
        let frames = totalFloats / ch
        guard frames > 0 else { return }

        if ch == 1 {
            ringBuffer.pushMono(ptr: ptr, count: frames)
        } else {
            ringBuffer.pushInterleaved(ptr: ptr, channels: ch, count: frames)
        }
    }

    private func handleCoreAudioInput(_ inputData: UnsafePointer<AudioBufferList>) {
        guard isCaptureActive else { return }
        let abl = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inputData))
        guard abl.count > 0 else { return }

        if captureIsNonInterleaved {
            if abl.count >= 2,
               let lPtr = abl[0].mData?.assumingMemoryBound(to: Float.self),
               let rPtr = abl[1].mData?.assumingMemoryBound(to: Float.self) {
                let frames = Int(abl[0].mDataByteSize) / MemoryLayout<Float>.size
                if frames > 0 {
                    ringBuffer.push(leftPtr: lPtr, rightPtr: rPtr, count: frames)
                }
            } else if let mPtr = abl[0].mData?.assumingMemoryBound(to: Float.self) {
                let frames = Int(abl[0].mDataByteSize) / MemoryLayout<Float>.size
                if frames > 0 {
                    ringBuffer.pushMono(ptr: mPtr, count: frames)
                }
            }
        } else {
            let buf = abl[0]
            guard let ptr = buf.mData?.assumingMemoryBound(to: Float.self) else { return }
            let ch = max(1, Int(buf.mNumberChannels))
            let totalFloats = Int(buf.mDataByteSize) / MemoryLayout<Float>.size
            let frames = totalFloats / ch
            if frames > 0 {
                if ch == 1 {
                    ringBuffer.pushMono(ptr: ptr, count: frames)
                } else {
                    ringBuffer.pushInterleaved(ptr: ptr, channels: ch, count: frames)
                }
            }
        }
    }

    private func stopCaptureEngine() {
        isCaptureActive = false

        if let session = captureSession {
            captureSession = nil
            captureQueue.async {
                if session.isRunning {
                    session.stopRunning()
                }
            }
        }

        if let procID = captureIOProcID, activeCaptureDeviceID != 0 {
            AudioDeviceStop(activeCaptureDeviceID, procID)
            AudioDeviceDestroyIOProcID(activeCaptureDeviceID, procID)
        }
        captureIOProcID = nil
        activeCaptureDeviceID = 0
        ringBuffer.reset()
    }

    private func stopAllPlayback() {
        playbackEpoch += 1
        stopCaptureEngine()
        playerNode.stop()
        stopOutputIO()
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
        let boostDb = masterVolume > 1.0 ? 20.0 * log10(masterVolume) : 0.0
        let totalDb = bypassed ? 0.0 : (preampDb + autoTrim + boostDb)
        eqUnit.globalGain = Float(max(-24.0, min(24.0, totalDb)))
        outputEngine.mainMixerNode.outputVolume = Float(max(0.0, min(1.0, masterVolume)))
    }

    // MARK: - Real-Time 30 Hz FFT Spectrum Analyzer

    private func startSpectrumTimer() {
        let timer = DispatchSource.makeTimerSource(queue: spectrumQueue)
        timer.schedule(deadline: .now() + .milliseconds(33), repeating: .milliseconds(33))
        timer.setEventHandler { [weak self] in
            self?.tickSpectrum()
        }
        timer.resume()
        spectrumTimer = timer
    }

    private func tickSpectrum() {
        guard isPlaying, let fftSetup else {
            DispatchQueue.main.async {
                if self.hasLiveSignal || self.peakDbfs > -59 {
                    self.hasLiveSignal = false
                    self.peakDbfs = -60
                    self.spectrumBins = [Float](repeating: 0, count: Self.spectrumBinCount)
                }
            }
            return
        }

        spectrumBuffer.readLatest(into: &fftMonoScratch)

        var peak: Float = 0
        for i in 0..<fftSize {
            let s = abs(fftMonoScratch[i])
            if s > peak { peak = s }
        }

        vDSP_vmul(fftMonoScratch, 1, hannWindow, 1, &fftMonoScratch, 1, vDSP_Length(fftSize))

        let halfN = fftSize / 2
        for i in 0..<halfN {
            fftReal[i] = fftMonoScratch[2 * i]
            fftImag[i] = fftMonoScratch[2 * i + 1]
        }

        fftReal.withUnsafeMutableBufferPointer { rBuf in
            fftImag.withUnsafeMutableBufferPointer { iBuf in
                var split = DSPSplitComplex(realp: rBuf.baseAddress!, imagp: iBuf.baseAddress!)
                vDSP_fft_zrip(fftSetup, &split, 1, log2n, FFTDirection(FFT_FORWARD))
                vDSP_zvmags(&split, 1, &fftMags, 1, vDSP_Length(halfN))
            }
        }

        let sampleRate = Float(max(8000.0, currentGraphSampleRate))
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

            if self.sourceMode == .localFile,
               self.isPlaying,
               let file = self.audioFile,
               let nodeTime = self.playerNode.lastRenderTime,
               let playerTime = self.playerNode.playerTime(forNodeTime: nodeTime) {
                let fileRate = max(8000.0, file.fileFormat.sampleRate)
                let pRate = max(8000.0, playerTime.sampleRate)
                let elapsedFrames = Double(self.seekOffsetFrames) + Double(playerTime.sampleTime) * (fileRate / pRate)
                let nextTime = max(0, min(self.duration, elapsedFrames / fileRate))
                if abs(nextTime - self.currentTime) >= 0.04 {
                    self.currentTime = nextTime
                }
            }
        }
    }
}
