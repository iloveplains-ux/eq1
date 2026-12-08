import {
  CrossfeedMode,
  DEFAULT_20_BANDS,
  EqBandConfig,
  SubsonicFilterMode,
} from './eqPresets';

export type SynthTrackId = 'lofi-warm' | 'sub-pulse' | 'acoustic-arp' | 'pink-noise';

export interface SynthTrackInfo {
  id: SynthTrackId;
  title: string;
  subtitle: string;
  bpm: string;
}

export const SYNTH_TRACKS: SynthTrackInfo[] = [
  {
    id: 'lofi-warm',
    title: 'Analog Warmth Loop',
    subtitle: 'Full-spectrum Rhodes chord & sub groove',
    bpm: '86 BPM',
  },
  {
    id: 'sub-pulse',
    title: 'Sub-Bass & Crisp Hat',
    subtitle: 'Deep 38Hz fundamental + 12kHz transient',
    bpm: '122 BPM',
  },
  {
    id: 'acoustic-arp',
    title: 'Harmonic Acoustic Arp',
    subtitle: 'Midrange & upper-harmonic pluck sequence',
    bpm: '104 BPM',
  },
  {
    id: 'pink-noise',
    title: 'Pink Noise Reference',
    subtitle: 'Calibrated -3dB/octave acoustic reference',
    bpm: 'REF',
  },
];

export class EqAudioEngine {
  private ctx: AudioContext | null = null;
  private preampNode: GainNode | null = null;
  private subsonicFilterNode: BiquadFilterNode | null = null;
  private bassBoostNode: BiquadFilterNode | null = null;
  private bandFilters: BiquadFilterNode[] = [];

  // Stereo Width + Headphone Crossfeed
  private splitter: ChannelSplitterNode | null = null;
  private merger: ChannelMergerNode | null = null;
  private leftDirect: GainNode | null = null;
  private rightDirect: GainNode | null = null;
  private leftCross: GainNode | null = null;
  private rightCross: GainNode | null = null;

  // Crossfeed delayed low-passed stage
  private cfSplitter: ChannelSplitterNode | null = null;
  private cfMerger: ChannelMergerNode | null = null;
  private cfLeftMain: GainNode | null = null;
  private cfRightMain: GainNode | null = null;
  private cfLeftFeed: GainNode | null = null;
  private cfRightFeed: GainNode | null = null;
  private cfLeftDelay: DelayNode | null = null;
  private cfRightDelay: DelayNode | null = null;
  private cfLeftFilter: BiquadFilterNode | null = null;
  private cfRightFilter: BiquadFilterNode | null = null;

  private limiterNode: DynamicsCompressorNode | null = null;
  private masterGainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private timeDomainBuf = new Float32Array(new ArrayBuffer(2048 * 4));

  // Sources
  private audioElement: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private synthGain: GainNode | null = null;
  private synthTimer: number | null = null;
  private noiseNode: AudioBufferSourceNode | null = null;
  private activeSynthTrack: SynthTrackId | null = null;

  // State snapshot
  private bands: EqBandConfig[] = DEFAULT_20_BANDS.map((b) => ({ ...b, gain: 0 }));
  private preampDb = 0;
  private bassBoostDb = 0;
  private stereoWidthPct = 100;
  private crossfeedMode: CrossfeedMode = 'off';
  private subsonicHz: SubsonicFilterMode = 0;
  private masterVolume = 0.85;
  private bypassed = false;
  private limiterEnabled = true;
  private autoGainEnabled = true;

  public ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: 'playback' });
    this.ctx = ctx;

    // Build Audiophile DSP Chain:
    // source -> preamp -> subsonicHPF -> bassShelf -> 20x BiquadFilter -> stereoWidth -> crossfeed -> limiter -> masterGain -> analyser -> destination
    const preamp = ctx.createGain();
    preamp.channelCount = 2;
    preamp.channelCountMode = 'explicit';
    preamp.channelInterpretation = 'speakers';

    const subsonic = ctx.createBiquadFilter();
    subsonic.type = 'highpass';
    subsonic.frequency.value = 10;
    subsonic.Q.value = 0.707;

    const bassBoost = ctx.createBiquadFilter();
    bassBoost.type = 'lowshelf';
    bassBoost.frequency.value = 75;

    const filters = this.bands.map((band) => {
      const f = ctx.createBiquadFilter();
      f.type = band.type;
      f.frequency.value = band.frequency;
      f.Q.value = band.q;
      f.gain.value = band.gain;
      return f;
    });

    // Stereo width M/S matrix
    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);
    const leftDirect = ctx.createGain();
    const rightDirect = ctx.createGain();
    const leftCross = ctx.createGain();
    const rightCross = ctx.createGain();

    splitter.connect(leftDirect, 0);
    splitter.connect(rightDirect, 1);
    splitter.connect(leftCross, 0);
    splitter.connect(rightCross, 1);

    leftDirect.connect(merger, 0, 0);
    rightCross.connect(merger, 0, 0);
    rightDirect.connect(merger, 0, 1);
    leftCross.connect(merger, 0, 1);

    // Binaural Headphone Crossfeed Stage (280µs ITD + 700Hz ILD lowpass)
    const cfSplitter = ctx.createChannelSplitter(2);
    const cfMerger = ctx.createChannelMerger(2);
    const cfLeftMain = ctx.createGain();
    const cfRightMain = ctx.createGain();
    const cfLeftFeed = ctx.createGain();
    const cfRightFeed = ctx.createGain();

    const cfLeftDelay = ctx.createDelay(0.01);
    cfLeftDelay.delayTime.value = 0.00028;
    const cfRightDelay = ctx.createDelay(0.01);
    cfRightDelay.delayTime.value = 0.00028;

    const cfLeftFilter = ctx.createBiquadFilter();
    cfLeftFilter.type = 'lowpass';
    cfLeftFilter.frequency.value = 700;
    cfLeftFilter.Q.value = 0.707;

    const cfRightFilter = ctx.createBiquadFilter();
    cfRightFilter.type = 'lowpass';
    cfRightFilter.frequency.value = 700;
    cfRightFilter.Q.value = 0.707;

    cfSplitter.connect(cfLeftMain, 0);
    cfSplitter.connect(cfRightMain, 1);
    cfLeftMain.connect(cfMerger, 0, 0);
    cfRightMain.connect(cfMerger, 0, 1);

    // L -> delayed lowpass -> R, R -> delayed lowpass -> L
    cfSplitter.connect(cfLeftDelay, 0);
    cfLeftDelay.connect(cfLeftFilter);
    cfLeftFilter.connect(cfLeftFeed);
    cfLeftFeed.connect(cfMerger, 0, 1);

    cfSplitter.connect(cfRightDelay, 1);
    cfRightDelay.connect(cfRightFilter);
    cfRightFilter.connect(cfRightFeed);
    cfRightFeed.connect(cfMerger, 0, 0);

    // Protective Ceiling Limiter (-0.5 dBFS with gentle attack to prevent any startup pop)
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -0.5;
    limiter.knee.value = 3.0;
    limiter.ratio.value = 16.0;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.12;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.masterVolume;

    // 4096-bin high-res FFT for crisp 25Hz–20kHz resolution
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.82;

    // Connect chain
    preamp.connect(subsonic);
    subsonic.connect(bassBoost);
    let prev: AudioNode = bassBoost;
    for (const f of filters) {
      prev.connect(f);
      prev = f;
    }
    prev.connect(splitter);
    merger.connect(cfSplitter);
    cfMerger.connect(limiter);
    limiter.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.preampNode = preamp;
    this.subsonicFilterNode = subsonic;
    this.bassBoostNode = bassBoost;
    this.bandFilters = filters;
    this.splitter = splitter;
    this.merger = merger;
    this.leftDirect = leftDirect;
    this.rightDirect = rightDirect;
    this.leftCross = leftCross;
    this.rightCross = rightCross;

    this.cfSplitter = cfSplitter;
    this.cfMerger = cfMerger;
    this.cfLeftMain = cfLeftMain;
    this.cfRightMain = cfRightMain;
    this.cfLeftFeed = cfLeftFeed;
    this.cfRightFeed = cfRightFeed;
    this.cfLeftDelay = cfLeftDelay;
    this.cfRightDelay = cfRightDelay;
    this.cfLeftFilter = cfLeftFilter;
    this.cfRightFilter = cfRightFilter;

    this.limiterNode = limiter;
    this.masterGainNode = masterGain;
    this.analyserNode = analyser;

    this.applyAllParameters();
    return ctx;
  }

  public attachAudioElement(el: HTMLAudioElement) {
    const ctx = this.ensureContext();
    if (this.audioElement === el && this.mediaSource) return;
    if (this.mediaSource) {
      try {
        this.mediaSource.disconnect();
      } catch {
        // ignore
      }
    }
    this.audioElement = el;
    this.mediaSource = ctx.createMediaElementSource(el);
    if (this.preampNode) {
      this.mediaSource.connect(this.preampNode);
    }
  }

  public setBands(bands: EqBandConfig[]) {
    this.bands = bands.map((b) => ({ ...b }));
    this.applyAllParameters();
  }

  public setPreamp(db: number) {
    this.preampDb = db;
    this.applyAllParameters();
  }

  public setBassBoost(db: number) {
    this.bassBoostDb = db;
    this.applyAllParameters();
  }

  public setStereoWidth(pct: number) {
    this.stereoWidthPct = pct;
    this.applyAllParameters();
  }

  public setCrossfeedMode(mode: CrossfeedMode) {
    this.crossfeedMode = mode;
    this.applyAllParameters();
  }

  public setSubsonicFilter(hz: SubsonicFilterMode) {
    this.subsonicHz = hz;
    this.applyAllParameters();
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGainNode && this.ctx) {
      this.masterGainNode.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.015);
    }
  }

  public setBypassed(bypass: boolean) {
    this.bypassed = bypass;
    this.applyAllParameters();
  }

  public setLimiterEnabled(enabled: boolean) {
    this.limiterEnabled = enabled;
    this.applyAllParameters();
  }

  public setAutoGainEnabled(enabled: boolean) {
    this.autoGainEnabled = enabled;
    this.applyAllParameters();
  }

  private computeAutoGainDb(): number {
    if (!this.autoGainEnabled || this.bypassed) return 0;
    const maxBandBoost = Math.max(0, ...this.bands.map((b) => b.gain), this.bassBoostDb);
    if (maxBandBoost <= 0) return 0;
    return -Math.min(7.5, maxBandBoost * 0.55);
  }

  private applyAllParameters() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const effectivePreampDb = this.bypassed ? 0 : this.preampDb + this.computeAutoGainDb();
    const preampLinear = Math.pow(10, effectivePreampDb / 20);
    this.preampNode?.gain.setTargetAtTime(preampLinear, now, 0.02);

    if (this.subsonicFilterNode) {
      const hpfFreq = this.bypassed || this.subsonicHz === 0 ? 5 : this.subsonicHz;
      this.subsonicFilterNode.frequency.setTargetAtTime(hpfFreq, now, 0.02);
    }

    const effectiveBass = this.bypassed ? 0 : this.bassBoostDb;
    this.bassBoostNode?.gain.setTargetAtTime(effectiveBass, now, 0.02);

    this.bandFilters.forEach((filter, i) => {
      const band = this.bands[i];
      if (!band) return;
      if (filter.type !== band.type) {
        filter.type = band.type;
      }
      filter.frequency.setTargetAtTime(band.frequency, now, 0.02);
      filter.Q.setTargetAtTime(band.q, now, 0.02);
      filter.gain.setTargetAtTime(this.bypassed ? 0 : band.gain, now, 0.02);
    });

    // Stereo width
    const w = this.bypassed ? 1.0 : this.stereoWidthPct / 100;
    const direct = 0.5 + 0.5 * w;
    const cross = 0.5 - 0.5 * w;
    this.leftDirect?.gain.setTargetAtTime(direct, now, 0.02);
    this.rightDirect?.gain.setTargetAtTime(direct, now, 0.02);
    this.leftCross?.gain.setTargetAtTime(cross, now, 0.02);
    this.rightCross?.gain.setTargetAtTime(cross, now, 0.02);

    // Binaural Crossfeed
    const cfAmt = this.bypassed
      ? 0
      : this.crossfeedMode === 'studio'
      ? 0.28
      : this.crossfeedMode === 'subtle'
      ? 0.14
      : 0;
    const mainAmt = 1.0 - cfAmt * 0.35;
    this.cfLeftMain?.gain.setTargetAtTime(mainAmt, now, 0.02);
    this.cfRightMain?.gain.setTargetAtTime(mainAmt, now, 0.02);
    this.cfLeftFeed?.gain.setTargetAtTime(cfAmt, now, 0.02);
    this.cfRightFeed?.gain.setTargetAtTime(cfAmt, now, 0.02);

    if (this.limiterNode) {
      this.limiterNode.ratio.setTargetAtTime(this.limiterEnabled ? 20 : 1, now, 0.02);
      this.limiterNode.threshold.setTargetAtTime(this.limiterEnabled ? -0.5 : 0, now, 0.02);
    }
  }

  public getFrequencyResponse(
    frequencies: Float32Array<ArrayBuffer>
  ): Float32Array<ArrayBuffer> {
    if (this.bypassed) {
      return new Float32Array(new ArrayBuffer(frequencies.length * 4)).fill(0);
    }

    if (this.ctx && this.bandFilters.length === this.bands.length) {
      const totalMag = new Float32Array(new ArrayBuffer(frequencies.length * 4)).fill(1);
      const mag = new Float32Array(new ArrayBuffer(frequencies.length * 4));
      const phase = new Float32Array(new ArrayBuffer(frequencies.length * 4));

      if (this.subsonicFilterNode && this.subsonicHz > 0) {
        this.subsonicFilterNode.getFrequencyResponse(frequencies, mag, phase);
        for (let i = 0; i < frequencies.length; i++) totalMag[i] *= mag[i];
      }

      if (this.bassBoostNode && this.bassBoostDb !== 0) {
        this.bassBoostNode.getFrequencyResponse(frequencies, mag, phase);
        for (let i = 0; i < frequencies.length; i++) totalMag[i] *= mag[i];
      }

      for (const f of this.bandFilters) {
        f.getFrequencyResponse(frequencies, mag, phase);
        for (let i = 0; i < frequencies.length; i++) totalMag[i] *= mag[i];
      }

      const dbOut = new Float32Array(new ArrayBuffer(frequencies.length * 4));
      for (let i = 0; i < frequencies.length; i++) {
        const db = 20 * Math.log10(Math.max(totalMag[i], 1e-6));
        dbOut[i] = Math.max(-18, Math.min(18, db));
      }
      return dbOut;
    }

    // Analytical RBJ biquad evaluation before AudioContext initialization
    const fs = 48000;
    const totalMag = new Float32Array(new ArrayBuffer(frequencies.length * 4)).fill(1);

    const evalBiquad = (
      type: BiquadFilterType,
      f0: number,
      Q: number,
      gainDb: number
    ) => {
      if (type !== 'highpass' && Math.abs(gainDb) < 0.01) return;
      const A = Math.pow(10, gainDb / 40);
      const w0 = (2 * Math.PI * f0) / fs;
      const cosW0 = Math.cos(w0);
      const sinW0 = Math.sin(w0);
      const alpha = sinW0 / (2 * Math.max(0.1, Q));

      let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
      if (type === 'peaking') {
        b0 = 1 + alpha * A;
        b1 = -2 * cosW0;
        b2 = 1 - alpha * A;
        a0 = 1 + alpha / A;
        a1 = -2 * cosW0;
        a2 = 1 - alpha / A;
      } else if (type === 'lowshelf') {
        const sq = 2 * Math.sqrt(A) * alpha;
        b0 = A * (A + 1 - (A - 1) * cosW0 + sq);
        b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
        b2 = A * (A + 1 - (A - 1) * cosW0 - sq);
        a0 = A + 1 + (A - 1) * cosW0 + sq;
        a1 = -2 * (A - 1 + (A + 1) * cosW0);
        a2 = A + 1 + (A - 1) * cosW0 - sq;
      } else if (type === 'highshelf') {
        const sq = 2 * Math.sqrt(A) * alpha;
        b0 = A * (A + 1 + (A - 1) * cosW0 + sq);
        b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
        b2 = A * (A + 1 + (A - 1) * cosW0 - sq);
        a0 = A + 1 - (A - 1) * cosW0 + sq;
        a1 = 2 * (A - 1 - (A + 1) * cosW0);
        a2 = A + 1 - (A - 1) * cosW0 - sq;
      } else if (type === 'highpass') {
        b0 = (1 + cosW0) / 2;
        b1 = -(1 + cosW0);
        b2 = (1 + cosW0) / 2;
        a0 = 1 + alpha;
        a1 = -2 * cosW0;
        a2 = 1 - alpha;
      }

      for (let i = 0; i < frequencies.length; i++) {
        const w = (2 * Math.PI * frequencies[i]) / fs;
        const c1 = Math.cos(w);
        const s1 = Math.sin(w);
        const c2 = Math.cos(2 * w);
        const s2 = Math.sin(2 * w);
        const numR = b0 + b1 * c1 + b2 * c2;
        const numI = -b1 * s1 - b2 * s2;
        const denR = a0 + a1 * c1 + a2 * c2;
        const denI = -a1 * s1 - a2 * s2;
        const mag = Math.sqrt((numR * numR + numI * numI) / Math.max(1e-12, denR * denR + denI * denI));
        totalMag[i] *= mag;
      }
    };

    if (this.subsonicHz > 0) evalBiquad('highpass', this.subsonicHz, 0.707, 0);
    if (this.bassBoostDb !== 0) evalBiquad('lowshelf', 75, 0.707, this.bassBoostDb);
    for (const b of this.bands) {
      evalBiquad(b.type, b.frequency, b.q, b.gain);
    }

    const dbOut = new Float32Array(new ArrayBuffer(frequencies.length * 4));
    for (let i = 0; i < frequencies.length; i++) {
      const db = 20 * Math.log10(Math.max(totalMag[i], 1e-6));
      dbOut[i] = Math.max(-18, Math.min(18, db));
    }
    return dbOut;
  }

  public getSpectrumData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyserNode) return false;
    this.analyserNode.getByteFrequencyData(target);
    return true;
  }

  public getOutputPeakDb(): number {
    if (!this.analyserNode) return -60;
    this.analyserNode.getFloatTimeDomainData(this.timeDomainBuf);
    let peak = 0;
    for (let i = 0; i < this.timeDomainBuf.length; i++) {
      const abs = Math.abs(this.timeDomainBuf[i]);
      if (abs > peak) peak = abs;
    }
    if (peak < 1e-5) return -60;
    return Math.max(-60, Math.min(0, 20 * Math.log10(peak)));
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  public async setOutputSinkId(deviceId: string): Promise<boolean> {
    if (!this.ctx) return false;
    const ctxWithSink = this.ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (typeof ctxWithSink.setSinkId === 'function') {
      try {
        await ctxWithSink.setSinkId(deviceId);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public startSynthTrack(trackId: SynthTrackId) {
    this.stopSynthTrack();
    const ctx = this.ensureContext();
    if (!this.preampNode) return;

    this.activeSynthTrack = trackId;
    const synthOut = ctx.createGain();
    synthOut.gain.value = 0.55;
    synthOut.connect(this.preampNode);
    this.synthGain = synthOut;

    if (trackId === 'pink-noise') {
      const bufferSize = ctx.sampleRate * 4;
      const buffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const output = buffer.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
          b6 = white * 0.115926;
        }
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      noise.connect(synthOut);
      noise.start();
      this.noiseNode = noise;
      return;
    }

    let step = 0;
    const triggerStep = () => {
      if (!this.ctx || !this.synthGain || this.activeSynthTrack !== trackId) return;
      const now = this.ctx.currentTime;

      if (trackId === 'lofi-warm') {
        const chords = [
          [174.61, 220.0, 261.63, 329.63],
          [164.81, 196.0, 246.94, 293.66],
          [146.83, 174.61, 220.0, 261.63],
          [130.81, 164.81, 196.0, 246.94],
        ];
        if (step % 8 === 0) {
          const chord = chords[Math.floor(step / 8) % chords.length];
          chord.forEach((freq, idx) => {
            const osc = this.ctx!.createOscillator();
            const g = this.ctx!.createGain();
            osc.type = idx === 0 ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(freq, now);
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.11, now + 0.08);
            g.gain.exponentialRampToValueAtTime(0.001, now + 2.4);
            osc.connect(g);
            g.connect(this.synthGain!);
            osc.start(now);
            osc.stop(now + 2.5);
          });
          const sub = this.ctx.createOscillator();
          const subG = this.ctx.createGain();
          sub.type = 'sine';
          sub.frequency.setValueAtTime(chord[0] / 2, now);
          subG.gain.setValueAtTime(0.001, now);
          subG.gain.linearRampToValueAtTime(0.28, now + 0.05);
          subG.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
          sub.connect(subG);
          subG.connect(this.synthGain);
          sub.start(now);
          sub.stop(now + 2.3);
        }
        if (step % 2 === 1) {
          this.triggerHat(now, 0.055);
        }
        if (step % 4 === 0) {
          this.triggerKick(now, 58, 0.28);
        }
      } else if (trackId === 'sub-pulse') {
        if (step % 4 === 0) {
          this.triggerKick(now, 38, 0.45);
        }
        if (step % 2 === 1) {
          this.triggerHat(now, 0.12);
        }
        const bassNotes = [43.65, 43.65, 51.91, 48.99];
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        const lpf = this.ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.setValueAtTime(420, now);
        osc.frequency.setValueAtTime(bassNotes[Math.floor(step / 4) % bassNotes.length], now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.18, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(lpf);
        lpf.connect(g);
        g.connect(this.synthGain);
        osc.start(now);
        osc.stop(now + 0.24);
      } else if (trackId === 'acoustic-arp') {
        const arp = [261.63, 329.63, 392.0, 493.88, 523.25, 493.88, 392.0, 329.63];
        const freq = arp[step % arp.length];
        const osc = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc2.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc2.frequency.setValueAtTime(freq * 2, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.18, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(g);
        osc2.connect(g);
        g.connect(this.synthGain);
        osc.start(now);
        osc2.start(now);
        osc.stop(now + 0.48);
        osc2.stop(now + 0.48);
        if (step % 4 === 0) {
          this.triggerKick(now, 72, 0.2);
        }
      }

      step++;
    };

    const intervalMs = trackId === 'lofi-warm' ? 348 : trackId === 'sub-pulse' ? 245 : 288;
    triggerStep();
    this.synthTimer = window.setInterval(triggerStep, intervalMs);
  }

  private triggerKick(now: number, baseFreq: number, amp: number) {
    if (!this.ctx || !this.synthGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 2.4, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.07);
    g.gain.setValueAtTime(amp, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.synthGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  private triggerHat(now: number, amp: number) {
    if (!this.ctx || !this.synthGain) return;
    const len = Math.floor(this.ctx.sampleRate * 0.05);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hpf = this.ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 7500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(amp, now);
    src.connect(hpf);
    hpf.connect(g);
    g.connect(this.synthGain);
    src.start(now);
  }

  public stopSynthTrack() {
    this.activeSynthTrack = null;
    if (this.synthTimer !== null) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    if (this.noiseNode) {
      try {
        this.noiseNode.stop();
        this.noiseNode.disconnect();
      } catch {
        // ignore
      }
      this.noiseNode = null;
    }
    if (this.synthGain) {
      try {
        this.synthGain.disconnect();
      } catch {
        // ignore
      }
      this.synthGain = null;
    }
  }
}

export const eqEngine = new EqAudioEngine();
