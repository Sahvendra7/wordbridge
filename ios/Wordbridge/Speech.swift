import Foundation
import AVFoundation
import Speech
import WordbridgeCore

/// On-device speech to text with SpeechAnalyzer + SpeechTranscriber (en-US). Audio never leaves the device and
/// is never stored; only the recognizer sees it. Not SFSpeechRecognizer: on the test iPad it needs Dictation on.
@MainActor @Observable final class Listener {
    enum State: Equatable { case checking, ready, listening, finishing, unavailable(String), denied, noSound }
    private(set) var state: State = .checking
    /// Live text while listening; the caller copies it into the editable transcript.
    private(set) var text = ""

    private let locale = Locale(identifier: "en-US")
    private let engine = AVAudioEngine()
    private var analyzer: SpeechAnalyzer?
    private var input: AsyncStream<AnalyzerInput>.Continuation?
    private var results: Task<Void, Never>?
    private var finalText = ""
    private var peaks: [Float] = []
    private var bufferSeconds = 0.1

    func check() async {
        let installed = await SpeechTranscriber.installedLocales.map { $0.identifier(.bcp47) }
        if !installed.contains(locale.identifier(.bcp47)) {
            state = .unavailable("Speech input isn't installed on this device. You can type instead.")
            return
        }
        switch AVAudioApplication.shared.recordPermission {
        case .denied: state = .denied
        default: state = .ready
        }
    }

    func start() async {
        guard state == .ready || state == .noSound else { return } // a second tap while running is ignored
        guard await AVAudioApplication.requestRecordPermission() else { state = .denied; return }
        let tr = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [.volatileResults], attributeOptions: [])
        guard let fmt = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [tr]) else {
            state = .unavailable("Speech input can't start on this device. You can type instead."); return
        }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker])
            try session.setActive(true)
            let an = SpeechAnalyzer(modules: [tr]); analyzer = an
            let (stream, cont) = AsyncStream<AnalyzerInput>.makeStream(); input = cont
            text = ""; finalText = ""; peaks = []
            results = Task { [weak self] in
                do {
                    for try await r in tr.results {
                        let t = String(r.text.characters)
                        guard let self else { return }
                        if r.isFinal { self.finalText += t; self.text = self.finalText } else { self.text = self.finalText + t }
                    }
                } catch {}
            }
            let node = engine.inputNode
            let inFmt = node.outputFormat(forBus: 0)
            guard let conv = AVAudioConverter(from: inFmt, to: fmt) else { throw CocoaError(.featureUnsupported) }
            bufferSeconds = 4096 / max(inFmt.sampleRate, 1)
            node.installTap(onBus: 0, bufferSize: 4096, format: inFmt) { [weak self] buf, _ in
                let cap = AVAudioFrameCount(Double(buf.frameLength) * fmt.sampleRate / inFmt.sampleRate) + 1
                guard let out = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: cap) else { return }
                var given = false
                conv.convert(to: out, error: nil) { _, status in
                    if given { status.pointee = .noDataNow; return nil }
                    given = true; status.pointee = .haveData; return buf
                }
                cont.yield(AnalyzerInput(buffer: out))
                var p: Float = 0
                if let ch = buf.floatChannelData?[0] { for i in 0..<Int(buf.frameLength) { p = max(p, abs(ch[i])) } }
                Task { @MainActor in self?.level(p) }
            }
            engine.prepare(); try engine.start()
            try await an.start(inputSequence: stream)
            state = .listening
        } catch {
            await teardown()
            state = .unavailable("Speech input can't start right now. You can type instead.")
        }
    }

    private func level(_ p: Float) {
        peaks.append(p)
        // The physical test iPad delivered buffers of pure zeros (Voice Memos was silent too).
        if state == .listening, isSilent(peaks: peaks, windowSeconds: 2, bufferSeconds: bufferSeconds) {
            state = .noSound
            Task { await stop(tail: false) }
        }
    }

    /// Keeps listening 1.5 s after the tap so the last word isn't cut off, then finalizes.
    func stop(tail: Bool = true) async {
        guard analyzer != nil else { return }
        let silent = state == .noSound
        if !silent { state = .finishing }
        if tail { try? await Task.sleep(for: .milliseconds(1500)) }
        engine.stop(); engine.inputNode.removeTap(onBus: 0); input?.finish()
        try? await analyzer?.finalizeAndFinishThroughEndOfInput()
        await results?.value
        await teardown()
        state = silent ? .noSound : .ready
    }

    private func teardown() async {
        if engine.isRunning { engine.stop(); engine.inputNode.removeTap(onBus: 0) }
        input?.finish(); input = nil; results = nil
        if let analyzer { await analyzer.cancelAndFinishNow() }
        analyzer = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}

/// Text to speech. Only ever called from an explicit tap on "Speak".
@MainActor final class Speaker: NSObject, AVSpeechSynthesizerDelegate {
    private let synth = AVSpeechSynthesizer()
    private(set) var lastSpoken: String?
    var onFinish: () -> Void = {}

    override init() { super.init(); synth.delegate = self }

    func speak(_ phrase: String) {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
        try? AVAudioSession.sharedInstance().setActive(true)
        synth.stopSpeaking(at: .immediate)
        let u = AVSpeechUtterance(string: phrase)
        u.rate = AVSpeechUtteranceDefaultSpeechRate * 0.9
        u.voice = AVSpeechSynthesisVoice(language: "en-US")
        lastSpoken = phrase
        synth.speak(u)
    }

    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didStart u: AVSpeechUtterance) {
        #if DEBUG
        print("WBTTS didStart \"\(u.speechString)\"")
        #endif
    }
    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        #if DEBUG
        print("WBTTS didFinish")
        #endif
        Task { @MainActor in self.onFinish() }
    }
}
