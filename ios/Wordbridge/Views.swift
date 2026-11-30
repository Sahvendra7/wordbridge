import SwiftUI
import WordbridgeCore

// MARK: Theme (same palette as web/src/style.css)

extension Color {
    init(light: UInt32, dark: UInt32) {
        func c(_ v: UInt32) -> UIColor { UIColor(red: CGFloat(v >> 16 & 0xff) / 255, green: CGFloat(v >> 8 & 0xff) / 255, blue: CGFloat(v & 0xff) / 255, alpha: 1) }
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? c(dark) : c(light) })
    }
    static let paper = Color(light: 0xfbfaf7, dark: 0x161615)
    static let line = Color(light: 0xd9d5cc, dark: 0x3a3833)
    static let chosen = Color(light: 0xe3f0f8, dark: 0x1d3242)
    static let warnBg = Color(light: 0xfff3d6, dark: 0x3a2f12)
    static let warnFg = Color(light: 0x6b4a00, dark: 0xffd98a)
    /// Text on the accent fill (web --accent-fg): white on blue, near-black on the light dark-mode blue.
    static let onAccent = Color(light: 0xffffff, dark: 0x0d1b24)
}

/// Keeps content at a comfortable reading width on iPad.
struct Column<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) { content }
                .frame(maxWidth: 720, alignment: .leading)
                .padding(.horizontal, 20).padding(.vertical, 16)
                .frame(maxWidth: .infinity)
        }
        .background(Color.paper)
        .scrollDismissesKeyboard(.interactively)
    }
}

struct BigButton: View {
    let title: String; var systemImage: String? = nil; var prominent = true; var action: () -> Void
    var body: some View {
        Button(action: action) {
            Label { Text(title) } icon: { if let systemImage { Image(systemName: systemImage) } }
                .font(.title3.weight(.semibold))
                .frame(maxWidth: .infinity, minHeight: 64)
        }
        .buttonStyle(.plain)
        .foregroundStyle(prominent ? Color.onAccent : Color.accentColor)
        .background(prominent ? Color.accentColor : Color.clear, in: .rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.accentColor, lineWidth: prominent ? 0 : 2))
        .contentShape(.rect(cornerRadius: 18))
    }
}

struct Banner: View {
    let text: String; var systemImage = "info.circle"; var warn = false
    var body: some View {
        Label(text, systemImage: systemImage)
            .font(.body.weight(warn ? .semibold : .regular))
            .foregroundStyle(warn ? Color.warnFg : .primary)
            .padding(14).frame(maxWidth: .infinity, alignment: .leading)
            .background(warn ? Color.warnBg : Color.chosen.opacity(0.6), in: .rect(cornerRadius: 14))
    }
}

struct MedicineNote: View {
    var body: some View { Banner(text: "Check with your doctor or pharmacist", systemImage: "cross.case", warn: true) }
}

struct SourceBadge: View {
    let source: Source; let ms: Int
    var body: some View {
        let icon = source == .onDevice ? "iphone" : source == .cloud ? "cloud" : "bookmark"
        let time = ms > 0 ? " · " + String(format: "%.1f s", Double(ms) / 1000) : ""
        Label(source.rawValue + time, systemImage: icon)
            .font(.subheadline.weight(.medium))
            .padding(.horizontal, 12).padding(.vertical, 6)
            .overlay(Capsule().strokeBorder(Color.line, lineWidth: 2))
            .accessibilityLabel("Answered \(source == .onDevice ? "on this device" : source == .cloud ? "by Cloud Help" : "from My words")\(ms > 0 ? ", in \(String(format: "%.1f", Double(ms) / 1000)) seconds" : "")")
    }
}

// MARK: Root

struct RootView: View {
    @Environment(AppModel.self) private var m
    @State private var chosen: String?
    @State private var evalOnLaunch = CommandLine.arguments.contains("-wbEval")

    var body: some View {
        @Bindable var m = m
        NavigationStack {
            Group {
                switch m.phase {
                case .thinking(let label): ThinkingView(label: label)
                case .results, .localUnavailable: ResultsView(chosen: $chosen)
                default: DescribeView(chosen: $chosen)
                }
            }
            .animation(.easeInOut(duration: 0.2), value: m.phase)
            .navigationTitle("Wordbridge")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink { MyWordsView(chosen: $chosen) } label: { Label("My words", systemImage: "bookmark") }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink { SettingsView() } label: { Label("Settings", systemImage: "gearshape") }
                }
            }
            .navigationDestination(item: $chosen) { ConfirmView(word: $0) }
            .navigationDestination(isPresented: $evalOnLaunch) { EvalView() }
        }
        .tint(Color.accentColor)
        .sheet(item: $m.pendingRescue) { RescueSheet(request: $0) }
        // VoiceOver doesn't reliably notice the whole screen swapping, so say what changed (web: the #live region).
        .onChange(of: m.phase) { _, p in
            let text: String? = switch p {
            case .thinking(let label): label
            case .results: "\(m.candidates.count) guesses. Is it one of these?"
            case .localUnavailable: m.candidates.isEmpty ? "No matches in My words. Nothing was sent." : "\(m.candidates.count) matches from My words."
            case .message(let s): s
            case .describeAgain: "Try describing it another way."
            case .describe: nil
            }
            if let text { AccessibilityNotification.Announcement(text).post() }
        }
    }
}

// MARK: Describe

struct DescribeView: View {
    @Environment(AppModel.self) private var m
    @Binding var chosen: String?
    @FocusState private var typing: Bool
    private let starters = ["You use it to ", "You find it in ", "It looks like ", "It's a kind of "]

    var body: some View {
        @Bindable var m = m
        Column {
            Text("Describe the word you're looking for. Say what it does, where it is, or what it looks like.")
                .font(.title3).foregroundStyle(.secondary)
            StatusCard()

            switch m.phase {
            case .describeAgain:
                Banner(text: m.cloudMode != .never ? "Try describing it another way. A category or first letter can help." :
                    "Try describing it another way. A category or first letter can help. For more guesses, you can change Cloud Help in Settings.")
            case .message(let s):
                Banner(text: s)
                if m.canAskCloud { BigButton(title: "Ask Cloud Help", systemImage: "cloud", prominent: false) { Task { await m.notIt() } } }
            default: EmptyView()
            }

            MicButton()

            VStack(alignment: .leading, spacing: 8) {
                Text(m.listener.state == .listening ? "Listening… you can fix any word after" : "What you said or typed")
                    .font(.headline)
                TextField("For example: the thing you cut bread with", text: $m.text, axis: .vertical)
                    .font(.title2).lineLimit(2...6).focused($typing)
                    .padding(14)
                    .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(typing ? Color.accentColor : Color.line, lineWidth: 2))
                    .submitLabel(.done)
                    .accessibilityHint("Edit this before finding your word")
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack { ForEach(starters, id: \.self) { s in
                        Button(s.trimmingCharacters(in: .whitespaces) + "…") { m.text += (m.text.isEmpty || m.text.hasSuffix(" ") ? "" : " ") + s; typing = true }
                            .buttonStyle(.bordered).controlSize(.large)
                    } }
                }
            }

            CueChips()

            BigButton(title: "Find my word", systemImage: "sparkle.magnifyingglass") {
                typing = false
                Task { await m.find() }
            }
            .disabled(m.cue.isEmpty)
            .opacity(m.cue.isEmpty ? 0.5 : 1)

            if !m.words.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("My words").font(.headline)
                    FlowRow(items: Array(m.words.suffix(8).reversed())) { w in
                        Button(w) { chosen = w }.buttonStyle(.bordered).controlSize(.large)
                            .accessibilityHint("Opens the word so you can say it")
                    }
                }
            }
        }
        .onChange(of: m.listener.text) { _, t in if !t.isEmpty { m.text = t } }
    }
}

struct StatusCard: View {
    @Environment(AppModel.self) private var m
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(m.localStatus, systemImage: m.ai.deviceReady && m.ai.deviceResponding != false ? "checkmark.circle" : "exclamationmark.circle")
            NavigationLink { SettingsView() } label: {
                Label("Cloud Help: \(m.cloudMode.title.lowercased())", systemImage: m.cloudMode == .never ? "icloud.slash" : "cloud")
            }
            if !m.ai.online { Label("Offline", systemImage: "wifi.slash") }
            if m.cloudMode == .always { Text(googleUseNote).font(.footnote) } // "Always" never shows the send sheet
        }
        .font(.subheadline).foregroundStyle(.secondary)
        .accessibilityElement(children: .combine)
    }
}

struct MicButton: View {
    @Environment(AppModel.self) private var m
    var body: some View {
        let l = m.listener
        switch l.state {
        case .unavailable(let why): Text(why).font(.subheadline).foregroundStyle(.secondary)
        case .denied: Text("Microphone access is off. Turn it on in Settings › Wordbridge, or type instead.").font(.subheadline).foregroundStyle(.secondary)
        case .checking: EmptyView()
        default:
            let on = l.state == .listening || l.state == .finishing
            VStack(alignment: .leading, spacing: 8) {
                Button {
                    Task { if on { await l.stop() } else { await l.start() } }
                } label: {
                    HStack(spacing: 14) {
                        Image(systemName: on ? "stop.circle.fill" : "mic.fill").font(.largeTitle)
                            .symbolEffect(.pulse, isActive: l.state == .listening)
                        Text(l.state == .finishing ? "Finishing…" : on ? "Listening — tap to stop" : "Tap and talk")
                            .font(.title2.weight(.semibold))
                    }
                    .frame(maxWidth: .infinity, minHeight: 88)
                }
                .buttonStyle(.plain)
                .foregroundStyle(on ? Color.onAccent : Color.accentColor)
                .background(on ? Color.accentColor : Color.clear, in: .rect(cornerRadius: 22))
                .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Color.accentColor, lineWidth: 3))
                .disabled(l.state == .finishing)
                .accessibilityLabel(on ? "Stop listening" : "Tap and talk")
                if l.state == .noSound {
                    Banner(text: "No sound from the microphone. Check it isn't covered or muted, or type instead.", systemImage: "mic.slash", warn: true)
                }
            }
        }
    }
}

struct CueChips: View {
    @Environment(AppModel.self) private var m
    var body: some View {
        @Bindable var m = m
        VStack(alignment: .leading, spacing: 8) {
            Text("It's a…").font(.headline)
            FlowRow(items: WordbridgeCore.Category.allCases.map(\.rawValue)) { c in
                let on = m.category?.rawValue == c
                Button(c) { m.category = on ? nil : WordbridgeCore.Category(rawValue: c) }
                    .buttonStyle(.bordered).controlSize(.large)
                    .tint(on ? Color.accentColor : .secondary)
                    .background(on ? Color.chosen : .clear, in: .capsule)
                    .accessibilityAddTraits(on ? .isSelected : [])
            }
            Menu {
                Button("No first letter") { m.letter = nil }
                ForEach(Array("ABCDEFGHIJKLMNOPQRSTUVWXYZ"), id: \.self) { ch in Button(String(ch)) { m.letter = ch } }
            } label: {
                Label(m.letter.map { "Starts with \($0)" } ?? "First letter", systemImage: "textformat.abc")
                    .font(.body.weight(.medium)).frame(minHeight: 44)
            }
        }
    }
}

/// Wrapping row of chips.
struct FlowRow<Content: View>: View {
    let items: [String]; @ViewBuilder var content: (String) -> Content
    var body: some View {
        FlowLayout(spacing: 8) { ForEach(items, id: \.self) { content($0) } }
    }
}

struct FlowLayout: Layout {
    var spacing: CGFloat = 8
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let w = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, maxX: CGFloat = 0
        for s in subviews {
            let d = s.sizeThatFits(.unspecified)
            if x > 0, x + d.width > w { x = 0; y += row + spacing; row = 0 }
            x += d.width + spacing; row = max(row, d.height); maxX = max(maxX, x)
        }
        return CGSize(width: min(maxX, w), height: y + row)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = b.minX, y = b.minY, row: CGFloat = 0
        for s in subviews {
            let d = s.sizeThatFits(.unspecified)
            if x > b.minX, x + d.width > b.maxX { x = b.minX; y += row + spacing; row = 0 }
            s.place(at: CGPoint(x: x, y: y), proposal: .unspecified)
            x += d.width + spacing; row = max(row, d.height)
        }
    }
}

// MARK: Thinking

struct ThinkingView: View {
    @Environment(AppModel.self) private var m
    let label: String
    var body: some View {
        VStack(spacing: 20) {
            VStack(spacing: 20) {
                ProgressView().controlSize(.large)
                Text(label).font(.title2).multilineTextAlignment(.center)
            }
            .accessibilityElement(children: .combine)
            // A slow or stuck answer must not trap the person; a late answer is dropped (lookupID).
            Button("Start over") { m.reset() }.font(.title3).frame(minHeight: 44)
                .accessibilityHint("Stops waiting and clears this lookup")
        }
        .padding(20)
        .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.paper)
    }
}

// MARK: Results

struct ResultsView: View {
    @Environment(AppModel.self) private var m
    @Environment(\.horizontalSizeClass) private var size
    @Binding var chosen: String?

    var body: some View {
        Column {
            if m.phase == .localUnavailable {
                Banner(text: "On-device AI isn't available on this device, so nothing was sent anywhere. Your description is kept.", systemImage: "iphone.slash")
                if m.cloudMode != .never, m.ai.online, !m.rescued {
                    BigButton(title: "Ask Cloud Help", systemImage: "cloud") { Task { await m.askOnce() } }
                }
                if m.candidates.isEmpty { Text("No matches in My words.").font(.title3).foregroundStyle(.secondary) }
                else { Text("From My words").font(.title2.weight(.semibold)) }
            } else {
                Text("Is it one of these?").font(.largeTitle.weight(.bold)).accessibilityAddTraits(.isHeader)
                if let s = m.source { SourceBadge(source: s, ms: m.ms) }
            }
            Text("“\(m.cue.isEmpty ? m.text : m.cue)”").font(.title3).italic().foregroundStyle(.secondary)
            if m.medicine { MedicineNote() }

            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 14), count: size == .regular ? 2 : 1), spacing: 14) {
                ForEach(Array(m.candidates.enumerated()), id: \.element) { i, w in
                    Button { if m.closing { Task { await m.closeTo(w) } } else { chosen = w } } label: {
                        HStack {
                            Text(w).font(.title.weight(.semibold)).multilineTextAlignment(.leading)
                            Spacer()
                            Image(systemName: "chevron.right").font(.title3).foregroundStyle(.secondary)
                        }
                        .padding(.horizontal, 20).frame(maxWidth: .infinity, minHeight: 76)
                        .contentShape(.rect(cornerRadius: 18))
                    }
                    .buttonStyle(.plain)
                    .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.line, lineWidth: 2))
                    .transition(.opacity.combined(with: .move(edge: .bottom)))
                    .accessibilityLabel("Guess \(i + 1) of \(m.candidates.count): \(w)")
                    .accessibilityHint(m.closing ? "Marks it as close, then looks for words near it on this device" : "Opens it so you can check and say it")
                }
            }

            if m.closing {
                Banner(text: "Tap the guess that's close to your word.", systemImage: "hand.point.up")
                BigButton(title: "Cancel", systemImage: "xmark", prominent: false) { m.closing = false }
            } else if m.phase == .results {
                BigButton(title: "None of these", systemImage: "xmark", prominent: false) { Task { await m.notIt() } }
                    .accessibilityHint(m.rescued || m.cloudMode == .never ? "Lets you describe it another way"
                        : m.cloudMode == .always ? "Asks Cloud Help for different guesses" : "Lets you ask Cloud Help. You'll see what would be sent first")
                if m.canClose {
                    BigButton(title: "One is close", systemImage: "scope", prominent: false) { m.closing = true }
                        .accessibilityHint("Then tap the guess that's near your word")
                }
            }
            Button("Change the description") { m.backToDescribe() }.font(.title3).frame(minHeight: 44)
            Button("Start over") { m.reset() }.font(.body).foregroundStyle(.secondary).frame(minHeight: 44)
        }
    }
}

// MARK: Confirm and speak

struct ConfirmView: View {
    @Environment(AppModel.self) private var m
    @Environment(\.dismiss) private var dismiss
    let word: String
    @State private var spoke = false

    var body: some View {
        Column {
            Text("You chose").font(.title3).foregroundStyle(.secondary)
            Text(word).font(.system(size: 56, weight: .bold, design: .rounded))
                .minimumScaleFactor(0.5).accessibilityAddTraits(.isHeader)
            if m.medicine { MedicineNote() }
            Text(m.phrase(for: word)).font(.title2)
                .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.chosen, in: .rect(cornerRadius: 16))
                .accessibilityLabel("Phrase to say: \(m.phrase(for: word))")

            BigButton(title: spoke ? "Say it again" : "Say it out loud", systemImage: "speaker.wave.2.fill") {
                m.speaker.speak(m.phrase(for: word)); spoke = true
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
            .accessibilityHint("Speaks the phrase aloud")

            if m.words.contains(word) && m.candidates.isEmpty {
                BigButton(title: "Done", systemImage: "checkmark", prominent: false) { dismiss() }
            } else {
                BigButton(title: "That's it — save to My words", systemImage: "checkmark", prominent: false) { m.confirm(word); dismiss() }
                BigButton(title: "Not this one", systemImage: "arrow.uturn.backward", prominent: false) { dismiss() }
            }
        }
        .navigationTitle("Check the word").navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: Ask Cloud Help once

/// The project uses the Gemini API's unpaid tier (Spark plan); its terms allow this use of what is sent (web: COPY.google).
let googleUseNote = "Cloud Help uses Google's free Gemini service. Google may use what is sent to improve its products, and people at Google may read it."

extension CloudMode {
    var title: String { switch self { case .ask: "Ask each time"; case .always: "Always"; case .never: "Never" } }
    var detail: String {
        switch self {
        case .ask: "Show me what would be sent, and send it only when I tap."
        case .always: "Send without asking when the guesses are wrong or this device can't guess."
        case .never: "Nothing I say leaves this device."
        }
    }
}

/// Shows the exact request before anything leaves the device. Send passes this same `request`.
struct RescueSheet: View {
    @Environment(AppModel.self) private var m
    let request: RescueRequest
    @State private var full = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Label("Ask Cloud Help for this word?", systemImage: "cloud").font(.title.weight(.bold))
                    .accessibilityAddTraits(.isHeader)
                Text("Cloud Help sends this to Google's Gemini once, to get different guesses.").font(.title3)
                    .fixedSize(horizontal: false, vertical: true)
                VStack(alignment: .leading, spacing: 10) {
                    Text("What will be sent").font(.headline)
                    field("What you said", "“\(request.said)”")
                    if !request.turnedDown.isEmpty { field("Guesses you turned down", request.turnedDown.joined(separator: ", ")) }
                    if !request.close.isEmpty { field("Close to your word", request.close.joined(separator: ", ")) }
                    if request.hidden { Text("A saved word was taken out and is shown as “…”.").font(.subheadline).foregroundStyle(.secondary) }
                    DisclosureGroup("See the full text", isExpanded: $full) {
                        Text(request.prompt).font(.footnote.monospaced()).textSelection(.enabled).padding(.top, 6)
                    }
                    .frame(minHeight: 44)
                }
                .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.accentColor, lineWidth: 2))
                Label("Never sent: your saved words, your voice, and your other lookups.", systemImage: "checkmark.shield")
                    .font(.subheadline).foregroundStyle(.secondary)
                Label(googleUseNote, systemImage: "exclamationmark.circle")
                    .font(.subheadline).foregroundStyle(.secondary)
                BigButton(title: "Send this once", systemImage: "paperplane") { Task { await m.rescue(request) } }
                BigButton(title: "Not now", prominent: false) { m.declineRescue() }
                Text("Change how Cloud Help asks in Settings: Ask each time, Always, or Never.").font(.footnote).foregroundStyle(.secondary)
            }
            .padding(24)
        }
        .presentationDetents([.large]).background(Color.paper)
        .interactiveDismissDisabled() // a choice, not a swipe: both buttons say what happens next
    }

    private func field(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.subheadline).foregroundStyle(.secondary)
            Text(value).font(.title3).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: My words

struct MyWordsView: View {
    @Environment(AppModel.self) private var m
    @Binding var chosen: String?
    @State private var newWord = ""
    @State private var confirmClear = false

    var body: some View {
        List {
            Section {
                HStack {
                    TextField("Add a word or name", text: $newWord).font(.title3).submitLabel(.done).onSubmit(add)
                    Button("Add", action: add).disabled(newWord.trimmingCharacters(in: .whitespaces).isEmpty)
                }.frame(minHeight: 52)
            } footer: { Text("Kept on this device only. Never sent to Cloud Help.") }
            Section {
                if m.words.isEmpty { Text("Words you confirm with “That's it” appear here.").foregroundStyle(.secondary) }
                ForEach(m.words, id: \.self) { w in
                    Button { chosen = w } label: { Text(w).font(.title2).frame(maxWidth: .infinity, minHeight: 52, alignment: .leading) }
                        .foregroundStyle(.primary)
                        .accessibilityHint("Opens it so you can say it")
                        .swipeActions { Button("Remove", role: .destructive) { m.removeWord(w) } }
                }
                .onDelete { idx in idx.map { m.words[$0] }.forEach(m.removeWord) }
            }
            if !m.words.isEmpty {
                Section { Button("Clear all My words", role: .destructive) { confirmClear = true } }
            }
        }
        .navigationTitle("My words")
        .toolbar { EditButton() }
        .confirmationDialog("Remove all saved words from this device?", isPresented: $confirmClear, titleVisibility: .visible) {
            Button("Clear all", role: .destructive) { m.clearWords() }
        }
    }
    private func add() { m.addWord(newWord); newWord = "" }
}

// MARK: Settings

struct SettingsView: View {
    @Environment(AppModel.self) private var m
    var body: some View {
        @Bindable var m = m
        Form {
            Section {
                Picker(selection: $m.cloudMode) {
                    ForEach(CloudMode.allCases, id: \.self) { mode in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(mode.title).font(.title3)
                            Text(mode.detail).font(.footnote).foregroundStyle(.secondary)
                        }
                        .frame(minHeight: 52, alignment: .leading)
                        .tag(mode)
                    }
                } label: { Text("Cloud Help") }
                .pickerStyle(.inline).labelsHidden()
            } header: { Text("Cloud Help") } footer: {
                Text("Cloud Help sends what you said to Google's Gemini when the guesses on this device are wrong. Your saved words are never sent. Sound is never sent: only the text. " + googleUseNote)
            }
            Section("On this device") {
                Label(m.localStatus, systemImage: m.ai.deviceReady ? "checkmark.circle" : "exclamationmark.circle")
                Text("Guesses are made on this device first. Cloud Help can be asked when this device can't answer, or when you tap “None of these”, as you set it above.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            Section("About") {
                Text("Wordbridge is a word-finding aid for conversation, not therapy. Nothing is spoken until you tap “Say it out loud”.")
                NavigationLink("Benchmark (40 cues)") { EvalView() }
            }
        }
        .navigationTitle("Settings")
    }
}
