#if DEBUG
import SwiftUI
import WordbridgeCore

/// Runs the published 40-cue set (eval/cues-v1.json, bundled) with the bare v1 prompt, through the app's own
/// Firebase AI Logic client and App Check. Writes Documents/eval-<path>-<time>.json and prints WBEVAL lines.
@MainActor @Observable final class EvalRunner {
    struct Cue: Codable { let id: Int; let cue: String; let accept: [String]; let tag: String? }
    struct Row: Codable { let id: Int; let hit: Bool; let ms: Int; let modelVersion: String; let cands: [String]; let error: String? }
    private struct CueFile: Codable { let cues: [Cue] }

    private(set) var rows: [Row] = []
    private(set) var running = false
    private(set) var summary = ""

    /// `escalate` replays the app's own "None of these" loop (AppModel.notIt): device first; on a miss or device
    /// error, one cloud call with escalationPrompt and the rejected words filtered out, as the app does.
    func run(_ route: AIService.Route, ai: AIService, escalate: Bool = false) async {
        guard !running, let url = Bundle.main.url(forResource: "cues-v1", withExtension: "json"),
              let cues = try? JSONDecoder().decode(CueFile.self, from: Data(contentsOf: url)).cues else { return }
        running = true; rows = []; summary = ""
        for (i, c) in cues.enumerated() {
            // Free-tier cloud quota: pace cloud-capable calls 4.5 s apart (same as web).
            if route != .deviceOnly, !escalate, i > 0 { try? await Task.sleep(for: .milliseconds(4500)) }
            var r = await ai.ask(fillPrompt(c.cue), route: route)
            if escalate {
                let device = try? r.get()
                if device.map({ !isHit($0.candidates, c.accept) }) ?? true {
                    let rejected = device?.candidates ?? []
                    try? await Task.sleep(for: .milliseconds(4500))
                    r = await ai.ask(escalationPrompt(parts: [c.cue], myWords: [], rejected: rejected), route: .cloudOnly).map {
                        .init(text: "", candidates: $0.candidates.filter { !rejected.contains($0) }, source: $0.source,
                              modelVersion: $0.modelVersion, ms: (device?.ms ?? 0) + $0.ms)
                    }
                }
            }
            let row: Row
            switch r {
            case .success(let a): row = Row(id: c.id, hit: isHit(a.candidates, c.accept), ms: a.ms, modelVersion: a.modelVersion, cands: a.candidates, error: nil)
            case .failure(let f): row = Row(id: c.id, hit: false, ms: 0, modelVersion: "", cands: [], error: "\(f)")
            }
            rows.append(row)
            print("WBEVAL " + (String(data: try! JSONEncoder().encode(row), encoding: .utf8) ?? ""))
        }
        let hits = rows.filter(\.hit).count
        let times = rows.filter { $0.error == nil }.map(\.ms).sorted()
        let median = times.isEmpty ? 0 : times[times.count / 2]
        let sources = Dictionary(grouping: rows, by: { $0.modelVersion.isEmpty ? "error" : $0.modelVersion }).mapValues(\.count)
        summary = "\(hits)/\(rows.count) top-5 · median \(String(format: "%.2f", Double(median) / 1000)) s · \(sources.map { "\($0.key): \($0.value)" }.sorted().joined(separator: ", "))"
        let name = escalate ? "escalate" : route.rawValue
        let out: [String: Any] = ["route": name, "hits": hits, "n": rows.count, "medianMs": median, "sources": sources,
                                  "device": UIDevice.current.model, "system": UIDevice.current.systemVersion,
                                  "simulator": ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"] ?? "no",
                                  "when": ISO8601DateFormatter().string(from: Date()),
                                  "rows": rows.map { ["id": $0.id, "hit": $0.hit, "ms": $0.ms, "modelVersion": $0.modelVersion, "cands": $0.cands, "error": $0.error ?? ""] }]
        if let data = try? JSONSerialization.data(withJSONObject: out, options: [.prettyPrinted, .sortedKeys]),
           let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
            try? data.write(to: dir.appendingPathComponent("eval-\(name)-\(Int(Date().timeIntervalSince1970)).json"))
        }
        print("WBEVAL-SUMMARY \(name) \(summary)")
        running = false
    }
}

struct EvalView: View {
    @Environment(AppModel.self) private var m
    @State private var runner = EvalRunner()
    private var cloudOK: Bool { benchmarkAllowed(cloudCapable: true, mode: m.cloudMode) }

    var body: some View {
        List {
            Section {
                Text("40 synthetic cues written by the team, not by people with aphasia. A hit means the target is in the top 5.")
                    .font(.footnote)
                Text(m.cloudMode == .never ? "Cloud Help is set to Never, so only the on-device run is available."
                     : "The cloud, hybrid and Cloud Help runs send these 40 test cues (never your own words) to Google's Gemini.")
                    .font(.footnote).foregroundStyle(.secondary)
                Button("Run on this device only") { Task { await runner.run(.deviceOnly, ai: m.ai) } }.disabled(runner.running || !m.ai.deviceReady)
                Button("Run in the cloud only") { Task { await runner.run(.cloudOnly, ai: m.ai) } }.disabled(runner.running || !m.ai.online || !cloudOK)
                Button("Run hybrid (Firebase routing)") { Task { await runner.run(.hybrid, ai: m.ai) } }.disabled(runner.running || !cloudOK)
                Button("Run device, then Cloud Help on a miss") { Task { await runner.run(.deviceOnly, ai: m.ai, escalate: true) } }
                    .disabled(runner.running || !m.ai.deviceReady || !m.ai.online || !cloudOK)
                if runner.running { ProgressView("\(runner.rows.count) / 40") }
                if !runner.summary.isEmpty { Text(runner.summary).font(.headline) }
            }
            Section("Results") {
                ForEach(runner.rows, id: \.id) { r in
                    HStack {
                        GlyphIcon(r.hit ? .done : .close, r.hit ? .solid : .line, size: 20).foregroundStyle(r.hit ? .green : .red)
                        Text("#\(r.id)")
                        Text(r.error ?? r.cands.joined(separator: ", ")).font(.footnote).lineLimit(2)
                        Spacer()
                        Text("\(r.ms) ms").font(.caption).monospacedDigit()
                    }
                }
            }
        }
        .navigationTitle("Benchmark")
        .task {
            // Automation hook for the recorded benchmark runs: launch with `-wbEval deviceOnly|cloudOnly|hybrid|escalate`.
            if let i = CommandLine.arguments.firstIndex(of: "-wbEval"), i + 1 < CommandLine.arguments.count {
                let arg = CommandLine.arguments[i + 1]
                guard benchmarkAllowed(cloudCapable: arg != AIService.Route.deviceOnly.rawValue, mode: m.cloudMode) else { return } // Never covers automation too
                if arg == "escalate" { await runner.run(.deviceOnly, ai: m.ai, escalate: true) }
                else if let r = AIService.Route(rawValue: arg) { await runner.run(r, ai: m.ai) }
            }
        }
    }
}
#endif
