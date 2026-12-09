import SwiftUI

struct EqCurveView: View {
    let bands: [MacEqBand]
    @Binding var selectedBandIndex: Int
    let bypassed: Bool
    let isPlaying: Bool
    let spectrumBins: [Float]
    let peakDbfs: Float
    let hasLiveSignal: Bool
    let palette: WadaPalette
    let onChangeGain: (Int, Double) -> Void

    private let minFreq = 20.0
    private let maxFreq = 20000.0
    private let minDb = -14.0
    private let maxDb = 14.0

    var body: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .topLeading) {
                TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { timeline in
                    let t = timeline.date.timeIntervalSinceReferenceDate
                    let pulse = 0.5 + 0.5 * sin(t * 3.8)

                    GeometryReader { geo in
                        Canvas { context, size in
                            let padX: CGFloat = 28
                            let padTop: CGFloat = 24
                            let padBottom: CGFloat = 22
                            let plotW = max(10, size.width - padX * 2)
                            let plotH = max(10, size.height - padTop - padBottom)

                            // Horizontal dB lines
                            for db in [-12.0, -6.0, 0.0, 6.0, 12.0] {
                                let y = padTop + dbToY(db, height: plotH)
                                var grid = Path()
                                grid.move(to: CGPoint(x: padX, y: y))
                                grid.addLine(to: CGPoint(x: size.width - padX, y: y))
                                let lineColor = db == 0
                                    ? palette.text.opacity(0.22)
                                    : palette.border.opacity(0.55)
                                context.stroke(grid, with: .color(lineColor), lineWidth: db == 0 ? 1.2 : 1.0)

                                let labelText = Text(db > 0 ? "+\(Int(db))" : "\(Int(db))")
                                    .font(.system(size: 9, weight: .medium, design: .monospaced))
                                    .foregroundColor(db == 0 ? palette.text : palette.textMuted)
                                context.draw(labelText, at: CGPoint(x: 13, y: y))
                            }

                            // Vertical octave markers
                            let gridFreqs: [(Double, String)] = [
                                (25, "25"), (63, "63"), (125, "125"), (250, "250"), (500, "500"),
                                (1000, "1k"), (2000, "2k"), (4000, "4k"), (8000, "8k"), (16000, "16k")
                            ]
                            for (freq, lbl) in gridFreqs {
                                let x = padX + freqToX(freq, width: plotW)
                                var vline = Path()
                                vline.move(to: CGPoint(x: x, y: padTop))
                                vline.addLine(to: CGPoint(x: x, y: padTop + plotH))
                                context.stroke(vline, with: .color(palette.border.opacity(0.45)), lineWidth: 1)

                                let fText = Text(lbl)
                                    .font(.system(size: 9, weight: .medium, design: .monospaced))
                                    .foregroundColor(palette.textMuted)
                                context.draw(fText, at: CGPoint(x: x, y: size.height - 10))
                            }

                            // Live 64-bin FFT Spectrum Silhouette (or soft ambient shimmer when silent)
                            let binCount = max(2, spectrumBins.count)
                            var specPath = Path()
                            specPath.move(to: CGPoint(x: padX, y: padTop + plotH))
                            for i in 0..<binCount {
                                let norm = Double(i) / Double(binCount - 1)
                                let freq = minFreq * pow(16000.0 / minFreq, norm)
                                let x = padX + freqToX(freq, width: plotW)
                                let mag: CGFloat
                                if hasLiveSignal {
                                    mag = CGFloat(spectrumBins[i])
                                } else {
                                    let w1 = 0.5 + 0.5 * sin(t * 1.4 + norm * 7.5)
                                    let w2 = 0.5 + 0.5 * sin(-t * 0.9 + norm * 14.0)
                                    mag = CGFloat(0.04 + 0.07 * w1 * w2)
                                }
                                let y = padTop + plotH - mag * plotH * 0.86
                                specPath.addLine(to: CGPoint(x: x, y: y))
                            }
                            specPath.addLine(to: CGPoint(x: padX + plotW, y: padTop + plotH))
                            specPath.closeSubpath()

                            let specTopColor = bypassed
                                ? palette.textMuted.opacity(0.14)
                                : palette.accent.opacity(hasLiveSignal ? 0.34 : 0.14)
                            context.fill(
                                specPath,
                                with: .linearGradient(
                                    Gradient(colors: [specTopColor, palette.primary.opacity(0.03)]),
                                    startPoint: CGPoint(x: 0, y: padTop),
                                    endPoint: CGPoint(x: 0, y: padTop + plotH)
                                )
                            )

                            // Composite 20-Band Frequency Response Curve
                            let sampleCount = 180
                            let minLog = log10(minFreq)
                            let maxLog = log10(maxFreq)
                            let zeroY = padTop + dbToY(0, height: plotH)

                            var curvePath = Path()
                            var areaPath = Path()
                            areaPath.move(to: CGPoint(x: padX, y: zeroY))

                            for i in 0..<sampleCount {
                                let norm = Double(i) / Double(sampleCount - 1)
                                let freq = pow(10.0, minLog + norm * (maxLog - minLog))
                                let db = bypassed ? 0.0 : compositeResponseDb(at: freq)
                                let x = padX + freqToX(freq, width: plotW)
                                let y = padTop + dbToY(db, height: plotH)
                                let pt = CGPoint(x: x, y: y)
                                if i == 0 {
                                    curvePath.move(to: pt)
                                } else {
                                    curvePath.addLine(to: pt)
                                }
                                areaPath.addLine(to: pt)
                            }
                            areaPath.addLine(to: CGPoint(x: padX + plotW, y: zeroY))
                            areaPath.closeSubpath()

                            let curveColor = bypassed ? palette.textMuted : palette.primary
                            context.fill(
                                areaPath,
                                with: .color(bypassed ? palette.textMuted.opacity(0.08) : palette.primary.opacity(0.17))
                            )
                            context.stroke(
                                curvePath,
                                with: .color(curveColor),
                                style: StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round)
                            )

                            // 20 Interactive Nodes + Pulsing Halo
                            for (idx, band) in bands.enumerated() {
                                let x = padX + freqToX(band.frequency, width: plotW)
                                let g = bypassed ? 0.0 : band.gain
                                let y = padTop + dbToY(g, height: plotH)
                                let isSel = idx == selectedBandIndex

                                if isSel && !bypassed {
                                    let haloR = CGFloat(9.5 + pulse * 3.5)
                                    let haloRect = CGRect(x: x - haloR, y: y - haloR, width: haloR * 2, height: haloR * 2)
                                    context.fill(Path(ellipseIn: haloRect), with: .color(palette.accent.opacity(0.28 - pulse * 0.14)))
                                    context.stroke(Path(ellipseIn: haloRect), with: .color(palette.accent.opacity(0.85)), lineWidth: 1.8)
                                }

                                let r: CGFloat = isSel ? 5.5 : 3.8
                                let dotRect = CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)
                                context.fill(
                                    Path(ellipseIn: dotRect),
                                    with: .color(bypassed ? palette.textMuted : (isSel ? palette.accent : palette.primary))
                                )
                                context.stroke(Path(ellipseIn: dotRect), with: .color(palette.surfaceAlt), lineWidth: 1.4)
                            }
                        }
                        .contentShape(Rectangle())
                        .gesture(
                            DragGesture(minimumDistance: 0)
                                .onChanged { value in
                                    let padX: CGFloat = 28
                                    let padTop: CGFloat = 24
                                    let padBottom: CGFloat = 22
                                    let plotW = max(10, geo.size.width - padX * 2)
                                    let plotH = max(10, geo.size.height - padTop - padBottom)

                                    let localX = value.location.x - padX
                                    var bestIdx = selectedBandIndex
                                    var bestDist = CGFloat.infinity
                                    for (i, b) in bands.enumerated() {
                                        let bx = freqToX(b.frequency, width: plotW)
                                        let d = abs(bx - localX)
                                        if d < bestDist {
                                            bestDist = d
                                            bestIdx = i
                                        }
                                    }
                                    selectedBandIndex = bestIdx

                                    if !bypassed {
                                        let localY = value.location.y - padTop
                                        let rawDb = maxDb - (Double(localY) / Double(plotH)) * (maxDb - minDb)
                                        let snapped = (max(-12.0, min(12.0, rawDb)) * 10.0).rounded() / 10.0
                                        onChangeGain(bestIdx, snapped)
                                    }
                                }
                        )
                    }
                }

                // Top HUD Overlays
                HStack {
                    if bands.indices.contains(selectedBandIndex) {
                        let b = bands[selectedBandIndex]
                        let sign = b.gain > 0 ? "+" : ""
                        Text("B\(selectedBandIndex + 1) · \(Int(b.frequency.rounded())) Hz · Q \(String(format: "%.1f", b.q)) · \(sign)\(String(format: "%.1f", b.gain)) dB")
                            .font(.system(size: 11, weight: .medium, design: .monospaced))
                            .foregroundColor(palette.textMuted)
                    }
                    Spacer()
                    Text(
                        bypassed
                            ? "Bypassed"
                            : (hasLiveSignal ? "Peak \(String(format: "%.1f", peakDbfs)) dBFS" : (isPlaying ? "Peak -60.0 dBFS" : "20-Band DSP"))
                    )
                    .font(.system(size: 11, weight: .semibold, design: .monospaced))
                    .foregroundColor(bypassed ? palette.textMuted : palette.accent)
                }
                .padding(.horizontal, 30)
                .padding(.top, 8)
                .allowsHitTesting(false)
            }
            .frame(height: 220)
            .background(palette.surfaceAlt)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(palette.border, lineWidth: 1)
            )
        }
    }

    private func freqToX(_ freq: Double, width: CGFloat) -> CGFloat {
        let minLog = log10(minFreq)
        let maxLog = log10(maxFreq)
        let clamped = max(minFreq, min(maxFreq, freq))
        return CGFloat((log10(clamped) - minLog) / (maxLog - minLog)) * width
    }

    private func dbToY(_ db: Double, height: CGFloat) -> CGFloat {
        let clamped = max(minDb, min(maxDb, db))
        let norm = (maxDb - clamped) / (maxDb - minDb)
        return CGFloat(norm) * height
    }

    private func compositeResponseDb(at freq: Double) -> Double {
        let fs = 48000.0
        let w = 2.0 * .pi * freq / fs
        let cosW = cos(w)
        let sinW = sin(w)
        var totalDb = 0.0

        for band in bands {
            if abs(band.gain) < 0.01 { continue }
            let a = pow(10.0, band.gain / 40.0)
            let w0 = 2.0 * .pi * max(10.0, min(fs * 0.45, band.frequency)) / fs
            let cos0 = cos(w0)
            let sin0 = sin(w0)
            let q = max(0.2, band.q)
            let alpha = sin0 / (2.0 * q)

            let b0, b1, b2, a0, a1, a2: Double
            switch band.kind {
            case .lowShelf:
                let sq = 2.0 * sqrt(a) * alpha
                b0 = a * ((a + 1) - (a - 1) * cos0 + sq)
                b1 = 2 * a * ((a - 1) - (a + 1) * cos0)
                b2 = a * ((a + 1) - (a - 1) * cos0 - sq)
                a0 = (a + 1) + (a - 1) * cos0 + sq
                a1 = -2 * ((a - 1) + (a + 1) * cos0)
                a2 = (a + 1) + (a - 1) * cos0 - sq
            case .highShelf:
                let sq = 2.0 * sqrt(a) * alpha
                b0 = a * ((a + 1) + (a - 1) * cos0 + sq)
                b1 = -2 * a * ((a - 1) + (a + 1) * cos0)
                b2 = a * ((a + 1) + (a - 1) * cos0 - sq)
                a0 = (a + 1) - (a - 1) * cos0 + sq
                a1 = 2 * ((a - 1) - (a + 1) * cos0)
                a2 = (a + 1) - (a - 1) * cos0 - sq
            case .peaking:
                b0 = 1 + alpha * a
                b1 = -2 * cos0
                b2 = 1 - alpha * a
                a0 = 1 + alpha / a
                a1 = -2 * cos0
                a2 = 1 - alpha / a
            }

            let cos2W = cos(2 * w)
            let sin2W = sin(2 * w)
            let nr = b0 + b1 * cosW + b2 * cos2W
            let ni = -b1 * sinW - b2 * sin2W
            let dr = a0 + a1 * cosW + a2 * cos2W
            let di = -a1 * sinW - a2 * sin2W
            let magSq = (nr * nr + ni * ni) / max(1e-12, dr * dr + di * di)
            totalDb += 10.0 * log10(max(1e-12, magSq))
        }

        return max(-14.0, min(14.0, totalDb))
    }
}
