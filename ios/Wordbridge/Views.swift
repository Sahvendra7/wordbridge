import SwiftUI
import WordbridgeCore

// MARK: Theme (the same colours as web/src/app/tokens.css)

extension Color {
    init(light: UInt32, dark: UInt32) {
        func c(_ v: UInt32) -> UIColor { UIColor(red: CGFloat(v >> 16 & 0xff) / 255, green: CGFloat(v >> 8 & 0xff) / 255, blue: CGFloat(v & 0xff) / 255, alpha: 1) }
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? c(dark) : c(light) })
    }
    static let paper = Color(light: 0xf1f3f8, dark: 0x151821)
    static let surface = Color(light: 0xffffff, dark: 0x1e2330)
    /// Edge of something to press or type in.
    static let line = Color(light: 0x7d828d, dark: 0x797a7e)
    /// Edge of a plain card.
    static let hair = Color(light: 0xcdd1db, dark: 0x3a404e)
    /// Quiet text. The system secondary grey is too faint on these backgrounds.
    static let muted = Color(light: 0x4a5263, dark: 0xbdbab0)
    static let ink = Color(light: 0x1e2430, dark: 0x1e2430)
    static let brandAccent = Color(light: 0x2b3a67, dark: 0x9db4ee)
    static let chosen = Color(light: 0xfbf0d9, dark: 0x332714)
    static let chosenBorder = Color(light: 0xa15c07, dark: 0xe8b35c)
    static let chosenFg = Color(light: 0x663800, dark: 0xf5dfac)
    static let warnBg = Color(light: 0xfcf4df, dark: 0x332714)
    static let warnFg = Color(light: 0x9a5b00, dark: 0xecc066)
    static let dangerBg = Color(light: 0xfceced, dark: 0x3b1a1f)
    static let dangerFg = Color(light: 0xa62b2b, dark: 0xf59898)
    static let hybridFg = Color(light: 0x145c63, dark: 0x70b8c2)
    /// Text on the accent fill (web --accent-fg): crisp white on Slate-Indigo, Obsidian on Soft Periwinkle.
    /// Amber always means "the word". The panel is the same indigo in light and dark.
    static let amber = Color(light: 0xe8a631, dark: 0xe8a631)
    static let panel = Color(light: 0x2b3a67, dark: 0x2b3a67)
    static let amberEdge = Color(light: 0xb58226, dark: 0xb58226)
    static let water = Color(light: 0x284781, dark: 0x3c5a8f)
    static let bank = Color(light: 0x1b2540, dark: 0x1b2540)
    /// One colour per tool, always beside its name.
    static let toolBlue = Color(light: 0x2459a8, dark: 0x8db8f5)
    static let toolGreen = Color(light: 0x1f6f4a, dark: 0x7fd1a6)
    static let toolTeal = Color(light: 0x14646c, dark: 0x7ccbd4)
    static let toolPlum = Color(light: 0x87376f, dark: 0xeba3d3)
    static let toolViolet = Color(light: 0x5b49a8, dark: 0xbdaef7)
    static let onAccent = Color(light: 0xffffff, dark: 0x151821)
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

/// A raised plank: the darker lower edge goes flat when it is pressed.
struct PlankStyle: ButtonStyle {
    var fill = Color.brandAccent, ink = Color.onAccent, edge = Color.clear, radius: CGFloat = 16
    func makeBody(configuration c: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        c.label.foregroundStyle(ink)
            .background {
                shape.fill(fill)
                    .overlay(alignment: .bottom) { Rectangle().fill(.black.opacity(0.2)).frame(height: c.isPressed ? 0 : 4) }
                    .clipShape(shape)
                    .overlay(shape.strokeBorder(edge, lineWidth: 1.5))
            }
            .contentShape(shape)
            .offset(y: c.isPressed ? 2 : 0)
            .animation(.easeOut(duration: 0.12), value: c.isPressed)
    }
}
/// The quiet version: a flat card that darkens a little when it is pressed.
struct FlatStyle: ButtonStyle {
    var fill = Color.surface, ink = Color.primary, edge = Color.line, width: CGFloat = 1.5, radius: CGFloat = 16
    func makeBody(configuration c: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        c.label.foregroundStyle(ink)
            .background(shape.fill(fill).overlay(shape.fill(Color.brandAccent.opacity(c.isPressed ? 0.12 : 0))))
            .overlay(shape.strokeBorder(edge, lineWidth: width)).contentShape(shape)
    }
}

struct BigButton: View {
    let title: String; var glyph: Glyph? = nil; var prominent = true; var amber = false; var action: () -> Void
    @Environment(\.paired) private var paired
    var body: some View {
        let button = Button(action: action) {
            HStack(spacing: 10) {
                if let glyph { GlyphIcon(glyph, size: paired ? 22 : 26) }
                Text(title).font(.atkinson(paired ? 18 : 20, .title3, prominent || amber ? "Bold" : "SemiBold")).multilineTextAlignment(.center)
            }
            .padding(.horizontal, paired ? 6 : 16).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 60, maxHeight: paired ? .infinity : nil)
        }
        if amber { button.buttonStyle(PlankStyle(fill: .amber, ink: .ink, edge: .amberEdge)) }
        else if prominent { button.buttonStyle(PlankStyle()) }
        else { button.buttonStyle(FlatStyle()) }
    }
}

struct Banner: View {
    let text: String; var glyph = Glyph.info; var warn = false; var danger = false
    var body: some View {
        HStack(alignment: .top, spacing: 12) { GlyphIcon(glyph, danger ? .solid : .line); Text(text) }
            .font(.atkinson(18, .body, warn || danger ? "SemiBold" : "Regular"))
            .foregroundStyle(danger ? Color.dangerFg : warn ? Color.warnFg : .primary)
            .padding(14).frame(maxWidth: .infinity, alignment: .leading)
            .background(danger ? Color.dangerBg : warn ? Color.warnBg : Color.surface, in: .rect(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(danger ? Color.dangerFg : warn ? Color.chosenBorder : Color.hair, lineWidth: 1.5))
    }
}

struct SafetyNote: View {
    let level: SafetyLevel
    var body: some View {
        switch level {
        case .none: EmptyView()
        case .medicine: Banner(text: "Check with your doctor or pharmacist before taking any medicine.", glyph: .pill, warn: true)
        case .health: Banner(text: "If this is happening to you now, call emergency services. Otherwise, check with your doctor or pharmacist.", glyph: .alert, warn: true)
        case .emergency: Banner(text: "If this is a medical emergency, call emergency services right away.", glyph: .alert, danger: true)
            OpenRow(title: "Open Emergency ID", glyph: .emergency) { EmergencyIDView() }
        }
    }
}

struct SourceBadge: View {
    let source: Source; let ms: Int
    @Environment(\.accessibilityDifferentiateWithoutColor) private var diffWithoutColor
    var body: some View {
        let isCloud = source == .cloud
        let icon: Glyph = source == .onDevice ? .shield : isCloud ? .cloud : .book
        let labelText = source == .onDevice ? "On this device, nothing sent" : isCloud ? "Cloud Help, sent once" : "From My words, nothing sent"
        let time = ms > 0 ? " (" + String(format: "%.1f s", Double(ms) / 1000) + ")" : ""
        let strokeColor: Color = isCloud ? .hybridFg : .brandAccent
        let strokeStyle = StrokeStyle(lineWidth: diffWithoutColor ? 2.0 : 1.5, dash: isCloud ? [4, 3] : [])
        Label(labelText + time, glyph: icon, isCloud ? .line : .solid, size: 20)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(strokeColor)
            .padding(.horizontal, 12).padding(.vertical, 6)
            .background(Color.surface, in: Capsule())
            .overlay(Capsule().strokeBorder(strokeColor, style: strokeStyle))
            .accessibilityLabel("Answered \(source == .onDevice ? "on this device, nothing sent" : isCloud ? "by Cloud Help, sent once" : "from My words, nothing sent")\(ms > 0 ? ", in \(String(format: "%.1f", Double(ms) / 1000)) seconds" : "")")
    }
}

// MARK: Root

struct RootView: View {
    @Environment(AppModel.self) private var m
    @State private var chosen: String?
    #if DEBUG
    @State private var evalOnLaunch = CommandLine.arguments.contains("-wbEval")
    #endif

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
            .font(.body)
            .navigationTitle("Wordbridge").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink { SettingsView() } label: { BarLabel(text: "Settings", glyph: .settings) }
                }
            }
            .navigationDestination(item: $chosen) { ConfirmView(word: $0) }
            #if DEBUG
            .navigationDestination(isPresented: $evalOnLaunch) { EvalView() }
            #endif
        }
        .font(.body).tint(Color.brandAccent)
        .sheet(item: $m.pendingRescue) { RescueSheet(request: $0) }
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
    @Environment(\.dynamicTypeSize) private var typeSize
    /// This screen stays alive under a pushed one: speech meant for a message must not land here too.
    @State private var visible = true
    @State private var hints = false

    var body: some View {
        @Bindable var m = m
        ScrollView {
            VStack(spacing: 6) {
                Text("Find the word you mean").font(.atkinson(33, .largeTitle, "Bold")).multilineTextAlignment(.center).foregroundStyle(.white)
                    .padding(.horizontal, 20).accessibilityAddTraits(.isHeader)
                Bridge(planks: [.said, .said, .gap, .said, .said], scene: true)
            }
            .padding(.top, 10).frame(maxWidth: .infinity)
            .background(alignment: .bottom) { Color.panel.padding(.top, -900) } // pulling down shows more sky, not paper
            VStack(alignment: .leading, spacing: 22) { content }
                .frame(maxWidth: 720).padding(.horizontal, 16).padding(.bottom, 28).padding(.top, -34).frame(maxWidth: .infinity)
        }
        .background(Color.paper)
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { Mark().frame(width: 42, height: 30) }.sharedBackgroundVisibility(.hidden)
            ToolbarItem(placement: .principal) { Text("") } // the picture says the name here; other screens still go back to "Wordbridge"
        }
        .toolbarBackground(Color.panel, for: .navigationBar).toolbarBackgroundVisibility(.visible, for: .navigationBar).toolbarColorScheme(.dark, for: .navigationBar)
        .onAppear { if m.category != nil || m.letter != nil || m.syllables != nil { hints = true } }
        .onChange(of: m.listener.text) { _, t in if visible, !t.isEmpty { m.text = t } }
        .toolbar {
            // Return adds a line, so without this large text hides the main button behind the keyboard.
            ToolbarItemGroup(placement: .keyboard) { Spacer(); Button("Done") { typing = false }.font(.headline) }
        }
        .onAppear { visible = true }.onDisappear { visible = false }
    }

    @ViewBuilder private var content: some View {
        @Bindable var m = m
        VStack(alignment: .leading, spacing: 16) {
            switch m.phase {
            case .describeAgain:
                Banner(text: m.cloudMode != .never ? "Try describing it another way. A category or first letter can help." :
                    "Try describing it another way. A category or first letter can help. For more guesses, change Cloud Help in Settings.")
            case .message(let s):
                Banner(text: s)
                if m.canAskCloud { BigButton(title: "Ask Cloud Help", glyph: .cloud, prominent: false) { Task { await m.notIt() } } }
            default: EmptyView()
            }

            MicButton()

            VStack(alignment: .leading, spacing: 10) {
                Text(m.listener.state == .listening ? "Listening… take your time between words" : "What is it like? What is it for?")
                    .font(.atkinson(20, .title3, "Bold"))
                TextField("What you said or typed", text: $m.text, prompt: Text("the thing… you cut bread with").foregroundStyle(Color.muted), axis: .vertical)
                    .font(.title2).lineLimit(2...6).focused($typing)
                    .padding(14)
                    .background(Color.surface, in: .rect(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(typing ? Color.brandAccent : Color.line, lineWidth: typing ? 2.5 : 1.5))
                    .submitLabel(.done)
                    .accessibilityHint("Edit this before finding your word")
                let matches = liveMatches(m.words, m.text)
                if !matches.isEmpty {
                    Text("From My words. Tap one if it is right.").small()
                    FlowRow(items: matches) { w in
                        Button { typing = false; m.pickSaved(w); chosen = w } label: { ChipLabel(text: w, glyph: .book) }.buttonStyle(FlatStyle(radius: 24))
                    }
                }
            }

            BigButton(title: "Find my word", glyph: .search, amber: true) {
                typing = m.cue.isEmpty // with nothing to go on, it takes them to the box
                if !m.cue.isEmpty { Task { await m.find() } }
            }
            Button(hints ? "Remove hints" : "Add a hint") { if hints { m.category = nil; m.letter = nil; m.syllables = nil }; hints.toggle() }
                .font(.atkinson(18, .body, "SemiBold")).underline().frame(maxWidth: .infinity, minHeight: 44)
            if !m.earlier.isEmpty {
                Text("Found so far: \(m.earlier.joined(separator: ", ")). These help this device guess your next word. They are never sent.").small()
                BigButton(title: "Start over", prominent: false) { m.forgetEarlier() }
            }
            if hints { CueChips { typing = true } } // below the button, so "Find my word" stays in view
        }
        .padding(18).background(Color.surface).clipShape(.rect(cornerRadius: 22, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Color.hair, lineWidth: 1.5))

        SafetyNote(level: m.safety)

        let one = typeSize.isAccessibilitySize
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: one ? 1 : 2), spacing: 12) {
            NavigationLink { MessageView() } label: { Tool("Write a message", .message) }.buttonStyle(ToolStyle(hue: .toolBlue))
            NavigationLink { PracticeView() } label: { Tool("Practise my words", .practice) }.buttonStyle(ToolStyle(hue: .toolGreen))
        }
        .padding(.bottom, -10)
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: one ? 1 : 3), spacing: 12) {
            NavigationLink { PicturesView() } label: { Tool("Pictures", .pictures, small: !one) }.buttonStyle(ToolStyle(hue: .toolPlum))
            NavigationLink { PartnerCoachingView() } label: { Tool("Talk with me", .talk, small: !one) }.buttonStyle(ToolStyle(hue: .toolTeal))
            NavigationLink { MyWordsView(chosen: $chosen) } label: { Tool("My words", .book, small: !one) }.buttonStyle(ToolStyle(hue: .toolViolet))
        }
        .padding(.bottom, -10)
        NavigationLink { EmergencyIDView() } label: {
            HStack(spacing: 10) { GlyphIcon(.emergency, .solid, size: 28); Text("Emergency ID").font(.atkinson(20, .title3, "Bold")) }.frame(maxWidth: .infinity, minHeight: 60)
        }
        .buttonStyle(FlatStyle(fill: .dangerBg, ink: .dangerFg, edge: .dangerFg, width: 2))

        if let p = m.storageProblem { Banner(text: p, glyph: .alert, warn: true) }

        if !m.words.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text("My words").font(.atkinson(23, .title2, "Bold")).accessibilityAddTraits(.isHeader)
                Shelf(words: Array(m.words.suffix(6).reversed()), hint: "Opens the word so you can say it") { chosen = $0 }
            }
        }
        StatusCard()
    }
}

/// Three planks of a rope bridge. The amber one is the word. The same mark as the app icon.
struct Mark: View {
    var body: some View {
        Canvas { ctx, size in
            let u = size.width / 70
            ctx.scaleBy(x: u, y: u); ctx.translateBy(x: -19, y: -28)
            func draw(_ d: String, _ c: Color, _ w: CGFloat, fill: Bool = false) {
                let p = Path(drawing: d)
                if fill { ctx.fill(p, with: .color(c)) }
                ctx.stroke(p, with: .color(c), style: .init(lineWidth: w, lineCap: .round, lineJoin: .round))
            }
            draw("M23 60.5Q35.6 50.1 41.1 34.1Q54 48.1 66.9 34.1Q72.4 50.1 85 60.5", .white.opacity(0.6), 3.4); draw("M41.1 50V33.1M66.9 50V33.1", .white, 4.6)
            draw("M23.6 63.8Q30.9 58.2 38.2 55.3L38.2 65.1Q30.9 68 23.6 73.6ZM69.8 55.3Q77.1 58.2 84.4 63.8L84.4 73.6Q77.1 68 69.8 65.1Z", .white, 3.2, fill: true); draw("M44 53.4Q54 50.8 64 53.4L64 63.2Q54 60.6 44 63.2Z", .amber, 3.2, fill: true)
        }
        .accessibilityHidden(true)
    }
}

struct BarLabel: View {
    let text: String, glyph: Glyph
    var body: some View { HStack(spacing: 6) { GlyphIcon(glyph, size: 21); Text(text).font(.atkinson(17, .body, "SemiBold")) }.padding(.horizontal, 4).dynamicTypeSize(...DynamicTypeSize.xxLarge) }
}

/// Heading and small print of a settings section.
struct SectionTitle: View {
    let text: String, glyph: Glyph
    var body: some View { Label(text, glyph: glyph).font(.headline).foregroundStyle(Color.primary).textCase(nil).padding(.bottom, 4) }
}
extension View {
    func small() -> some View { font(.subheadline).foregroundStyle(Color.muted) }
    /// A system list in the app's own colours.
    func listLook() -> some View { listRowBackground(Color.surface).listRowSeparatorTint(.hair) }
}

struct ChipLabel: View {
    let text: String; var glyph: Glyph? = nil; var on = false
    var body: some View {
        HStack(spacing: 7) { if let glyph { GlyphIcon(glyph, on ? .solid : .line, size: 21) }; Text(text).font(.atkinson(17, .body, "SemiBold")) }
            .padding(.horizontal, 16).frame(minHeight: 46)
    }
}

struct Tool: View {
    let title: String, glyph: Glyph, small: Bool
    init(_ title: String, _ glyph: Glyph, small: Bool = false) { self.title = title; self.glyph = glyph; self.small = small }
    var body: some View {
        VStack(alignment: small ? .center : .leading, spacing: 12) {
            GlyphIcon(glyph, .soft, size: 36)
            Text(title).font(.atkinson(small ? 17 : 19, .headline, "Bold")).multilineTextAlignment(small ? .center : .leading)
        }
        .padding(small ? 8 : 16).frame(maxWidth: .infinity, minHeight: 112, maxHeight: .infinity, alignment: small ? .center : .leading)
    }
}
/// One colour per tool: its icon, its edge and a light tint of it.
struct ToolStyle: ButtonStyle {
    let hue: Color
    @Environment(\.colorScheme) private var scheme
    func makeBody(configuration c: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        c.label.foregroundStyle(hue)
            .background(shape.fill(Color.surface).overlay(shape.fill(hue.opacity((scheme == .dark ? 0.2 : 0.13) + (c.isPressed ? 0.12 : 0)))))
            .overlay(shape.strokeBorder(hue.opacity(0.55), lineWidth: 1.5)).contentShape(shape)
            .scaleEffect(c.isPressed ? 0.98 : 1).animation(.easeOut(duration: 0.12), value: c.isPressed)
    }
}

struct StatusCard: View {
    @Environment(AppModel.self) private var m
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                Label(m.localStatus, glyph: m.ai.deviceReady && m.ai.deviceResponding != false ? .done : .device, size: 20)
                Spacer()
                NavigationLink { SettingsView() } label: {
                    Label("Cloud: \(m.cloudMode.title)", glyph: m.cloudMode == .never ? .cloudOff : .cloud, size: 20)
                }
            }
            if !m.ai.online { Label("Offline. Everything on this device still works.", glyph: .offline) }
            if m.cloudMode == .always { Text(googleUseNoteShort).font(.footnote) }
        }
        .font(.subheadline).foregroundStyle(Color.muted)
        .padding(12)
        .background(Color.surface, in: .rect(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Color.hair, lineWidth: 1))
        .accessibilityElement(children: .combine)
    }
}

struct MicButton: View {
    @Environment(AppModel.self) private var m
    var body: some View {
        let l = m.listener
        switch l.state {
        case .unavailable(let why): Text(why).font(.subheadline).foregroundStyle(Color.muted)
        case .denied: Text("Microphone access is off. Turn it on in Settings › Wordbridge, or type instead.").font(.subheadline).foregroundStyle(Color.muted)
        case .checking: EmptyView()
        default:
            let on = l.state == .listening || l.state == .finishing
            VStack(alignment: .leading, spacing: 8) {
                Button {
                    Task { if on { await l.stop() } else { await l.start() } }
                } label: {
                    HStack(spacing: 12) {
                        GlyphIcon(on ? .stop : .mic, .solid, size: 30)
                        Text(l.state == .finishing ? "Finishing…" : on ? "Listening. Tap to stop" : "Tap and talk").font(.atkinson(21, .title2, "Bold"))
                    }
                    .padding(.horizontal, 16).frame(maxWidth: .infinity, minHeight: 66)
                }
                .buttonStyle(FlatStyle(fill: on ? .chosen : .surface, ink: on ? .chosenFg : .brandAccent, edge: on ? .chosenBorder : .brandAccent, width: 2.5, radius: 18))
                .disabled(l.state == .finishing)
                .accessibilityLabel(on ? "Stop listening" : "Tap and talk")
                if l.state == .noSound {
                    Banner(text: "No sound from the microphone. Check it isn't covered or muted, or type instead.", glyph: .micOff, warn: true)
                }
            }
        }
    }
}

struct CueChips: View {
    private let pictures: [String: Glyph] = ["thing": .thing, "person": .person, "place": .mapPin, "food": .utensils, "action": .action, "feeling": .feeling, "medicine": .pill]
    @Environment(AppModel.self) private var m
    let typing: () -> Void
    private let starters = [("Found in…", "you find it in "), ("Used for…", "it is used for "), ("Looks like…", "it looks like "), ("Goes with…", "it goes with "), ("Sounds like…", "it sounds like ")]
    var body: some View {
        @Bindable var m = m
        VStack(alignment: .leading, spacing: 8) {
            Text("Start with…").font(.headline)
            FlowRow(items: starters.map(\.0)) { name in
                Button { m.text = (m.text.trimmingCharacters(in: .whitespacesAndNewlines) + " " + starters.first { $0.0 == name }!.1).drop { $0 == " " }.description; typing() } label: { ChipLabel(text: name) }
                    .buttonStyle(FlatStyle(radius: 24))
            }
            Text("It's a…").font(.headline)
            FlowRow(items: WordbridgeCore.Category.allCases.map(\.rawValue)) { c in
                let on = m.category?.rawValue == c
                Button { m.category = on ? nil : WordbridgeCore.Category(rawValue: c) } label: { ChipLabel(text: c, glyph: pictures[c], on: on) }
                    .buttonStyle(FlatStyle(fill: on ? .brandAccent : .surface, ink: on ? .onAccent : .primary, edge: on ? .brandAccent : .line, radius: 24))
                    .accessibilityAddTraits(on ? .isSelected : [])
            }
            Menu {
                Button("No first letter") { m.letter = nil }
                ForEach(Array("ABCDEFGHIJKLMNOPQRSTUVWXYZ"), id: \.self) { ch in Button(String(ch)) { m.letter = ch } }
            } label: {
                Label(m.letter.map { "Starts with \($0)" } ?? "First letter", glyph: .letters)
                    .font(.atkinson(18, .body, "SemiBold")).frame(minHeight: 48)
            }
            Text("How many beats?").font(.headline)
            FlowRow(items: SyllableHint.allCases.map(\.rawValue)) { b in
                let beats = SyllableHint(rawValue: b)!, on = m.syllables == beats
                Button { m.syllables = on ? nil : beats } label: { ChipLabel(text: beats.label) }
                    .buttonStyle(FlatStyle(fill: on ? .brandAccent : .surface, ink: on ? .onAccent : .primary, edge: on ? .brandAccent : .line, radius: 24))
                    .accessibilityAddTraits(on ? .isSelected : [])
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

// MARK: Thinking (Partner-Readable Holding Screen)

struct ThinkingView: View {
    @Environment(AppModel.self) private var m
    let label: String
    var body: some View {
        VStack(spacing: 20) {
            VStack(spacing: 16) {
                Bridge(planks: Array(repeating: .said, count: 5), laying: true)
                Text("Finding my word…").font(.title.weight(.bold))
                Text(label + " Please give me a moment.").font(.title3).foregroundStyle(Color.muted).multilineTextAlignment(.center)
            }
            .accessibilityElement(children: .combine)
            Button("Start over") { m.reset() }.font(.title3).frame(minHeight: 48)
                .accessibilityHint("Stops waiting and clears this lookup")
        }
        .padding(24)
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
                Banner(text: "On-device AI isn't available on this device, so nothing was sent anywhere. Your description is kept.", glyph: .device)
                if m.cloudMode != .never, m.ai.online, !m.rescued {
                    BigButton(title: "Ask Cloud Help", glyph: .cloud) { Task { await m.askOnce() } }
                }
                if m.candidates.isEmpty { Text("No matches in My words.").font(.title3).foregroundStyle(Color.muted) }
                else { Text("From My words").font(.title2.weight(.semibold)) }
            } else {
                Text("Is it one of these?").font(.atkinson(33, .largeTitle, "Bold")).accessibilityAddTraits(.isHeader)
                if let s = m.source { SourceBadge(source: s, ms: m.ms) }
            }
            Text("“\(ownWords(m.cue))”").font(.title3).foregroundStyle(Color.muted)
            SafetyNote(level: m.safety)

            if !m.closing, !m.candidates.isEmpty {
                if m.clues { Text("Tap a card for its letters, then the word.") }
                BigButton(title: m.clues ? "Show the words" : "Give me clues instead", glyph: m.clues ? .eye : .lightbulb, prominent: false) { m.clues.toggle() }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 14), count: size == .regular ? 2 : 1), spacing: 14) {
                ForEach(Array(m.candidates.enumerated()), id: \.element) { i, w in
                    if m.isCovered(w) { ClueRow(word: w) } else {
                    Button {
                        UISelectionFeedbackGenerator().selectionChanged()
                        if m.closing { Task { await m.closeTo(w) } } else { chosen = w }
                    } label: {
                        HStack {
                            Text(w).font(.title.weight(.semibold)).multilineTextAlignment(.leading)
                            Spacer()
                            GlyphIcon(.chevron).foregroundStyle(Color.muted)
                        }
                        .padding(.horizontal, 20).frame(maxWidth: .infinity, minHeight: 78)
                        .contentShape(.rect(cornerRadius: 18))
                    }
                    .buttonStyle(FlatStyle(radius: 18))
                    .transition(.opacity.combined(with: .move(edge: .bottom)))
                    .accessibilityLabel("Guess \(i + 1) of \(m.candidates.count): \(w)")
                    .accessibilityHint(m.closing ? "Marks it as close, then looks for words near it on this device" : "Opens it so you can check and say it")
                    }
                }
            }

            if m.closing {
                Banner(text: "Tap the guess that's close to your word.", glyph: .tap)
                BigButton(title: "Cancel", glyph: .close, prominent: false) { m.closing = false }
            } else if m.phase == .results {
                BigButton(title: "None of these", glyph: .close, prominent: false) { Task { await m.notIt() } }
                    .accessibilityHint(m.rescued || m.cloudMode == .never ? "Lets you describe it another way"
                        : m.cloudMode == .always ? "Asks Cloud Help for different guesses" : "Lets you ask Cloud Help. You'll see what would be sent first")
                if m.canClose {
                    BigButton(title: "One is close (stay on device)", glyph: .target, prominent: false) { m.closing = true }
                        .accessibilityHint("Then tap the guess that's near your word")
                }
            }
            Button("Change the description") { m.backToDescribe() }.font(.title3).frame(minHeight: 44)
            Button("Start over") { m.reset() }.font(.body).foregroundStyle(Color.muted).frame(minHeight: 44)
        }
    }
}

/// A guess that is still a clue, so the person can find the word themselves.
struct ClueRow: View {
    @Environment(AppModel.self) private var m
    let word: String
    var body: some View {
        let first = m.opened[word] == nil
        let clue = first ? firstHint(word) : lettersHint(word)
        Button { m.openClue(word); AccessibilityNotification.Announcement(first ? lettersHint(word) : word).post() } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 4) { Text(clue).font(.atkinson(23, .title2, "Bold")).multilineTextAlignment(.leading); Text(first ? "Tap for its letters" : "Tap for the word").small() }
                Spacer(minLength: 0)
                GlyphIcon(.lightbulb, .soft).foregroundStyle(Color.brandAccent)
            }
            .padding(.horizontal, 20).padding(.vertical, 12).frame(maxWidth: .infinity, minHeight: 78)
        }
        .buttonStyle(FlatStyle(edge: .brandAccent, radius: 18))
    }
}

// MARK: Confirm and speak (with Show Large + 180° Flip)

struct ConfirmView: View {
    @Environment(AppModel.self) private var m
    @Environment(\.dismiss) private var dismiss
    let word: String
    @State private var spoke = false
    @State private var large: Large?

    var body: some View {
        @Bindable var m = m
        Column {
            Bridge(planks: Array(repeating: .said, count: 5), word: word, drop: true)
            Text("You chose").font(.title3).foregroundStyle(Color.muted)
            Text(word).font(.atkinson(54, .largeTitle, "ExtraBold"))
                .minimumScaleFactor(0.5).accessibilityAddTraits(.isHeader)
            SafetyNote(level: m.safety)
            Text(m.phrase(for: word)).font(.title2)
                .foregroundStyle(Color.chosenFg)
                .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.chosen, in: .rect(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.chosenBorder, lineWidth: 2))
                .accessibilityLabel("Phrase to say: \(m.phrase(for: word))")

            BigButton(title: spoke ? "Say it again" : "Say it out loud", glyph: .speaker) {
                m.speaker.speak(m.phrase(for: word)); spoke = true
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            }
            .accessibilityHint("Speaks the phrase aloud")

            BigButton(title: "Say it slowly", glyph: .speaker, prominent: false) { m.speaker.speak(word, slowly: true) }
            BigButton(title: "Show large", glyph: .expand, prominent: false) { large = Large(word, say: m.phrase(for: word)) }

            if m.words.contains(word) && m.candidates.isEmpty {
                BigButton(title: "Done", glyph: .check, prominent: false) { dismiss() }
            } else {
                BigButton(title: "That's it, save to My words", glyph: .check, prominent: false) { m.confirm(word); dismiss() }
                BigButton(title: "Not this one", glyph: .undo, prominent: false) { dismiss() }
            }
            Sentences(word: word, large: $large)
        }
        .sheet(item: $m.pendingPhrases) { r in
            SendOnceSheet(what: "write sentences with your word", said: r.context.isEmpty ? r.word : "\(r.word): \(r.context)", hidden: r.hidden, prompt: r.prompt) { await m.sendPhrases(r, word) } cancel: { m.pendingPhrases = nil }
        }
        .onDisappear { if m.pendingPhrases == nil { m.stopPhrases() } }
        .navigationTitle("Check the word").navigationBarTitleDisplayMode(.inline)
        .showLarge($large, m.speaker)
    }
}

/// "Help me say it": sentences with the word, a line for when it gets stuck, and words that may come next.
struct Sentences: View {
    @Environment(AppModel.self) private var m
    let word: String; @Binding var large: Large?
    var body: some View {
        switch m.phrasePhase {
        case .results(let p, let source):
            let kept = m.phrasesKept(p, for: word)
            Heading("Ways to say it")
            SourceBadge(source: source, ms: 0)
            Text("Check that a sentence is true for you before you use it.").foregroundStyle(Color.muted)
            ForEach([p.short, p.polite, p.detailed].filter { !$0.isEmpty }, id: \.self) { SayRow(text: $0, large: $large) }
            if !p.backup.isEmpty { Heading("If the word gets stuck"); SayRow(text: p.backup, large: $large) }
            BigButton(title: kept ? "Sentences saved" : "Save these sentences", glyph: kept ? .check : .add, prominent: false) { m.keepPhrases(p, for: word) }.disabled(kept)
            if source == .onDevice, m.cloudMode != .never, m.ai.online {
                BigButton(title: "Ask Cloud Help instead", glyph: .cloud, prominent: false) { Task { await m.askCloudForPhrases(word) } }
            }
            if !p.followUps.isEmpty {
                Heading("Words that may come next")
                FlowRow(items: p.followUps) { w in Button { m.speaker.speak(w); large = Large(w) } label: { ChipLabel(text: w, glyph: .speaker) }.buttonStyle(FlatStyle(radius: 24)) }
            }
        case .thinking:
            HStack(spacing: 12) { ProgressView(); Text("Writing sentences…").font(.headline) }.frame(maxWidth: .infinity, minHeight: 56)
        case .idle, .problem:
            if case .problem(let why) = m.phrasePhase { Banner(text: why) }
            let saved = m.saved.practice[word]?.phrases ?? []
            if !saved.isEmpty { Heading("My sentences"); ForEach(saved, id: \.self) { SayRow(text: $0, large: $large) } }
            if m.ai.deviceReady || (m.cloudMode != .never && m.ai.online) {
                BigButton(title: "Help me say it in a sentence", glyph: .sentence, prominent: false) { Task { await m.askPhrases(word) } }
            }
        }
    }
}

/// Full screen for the other person. It can turn around, so someone across a table can read it.
struct ShowLargeView: View {
    @Environment(\.dismiss) private var dismiss
    let text: String
    let onSpeak: () -> Void
    @State private var turned = false

    var body: some View {
        VStack(spacing: 16) {
            Text(text)
                .font(.atkinson(text.count < 60 ? 64 : 34, .largeTitle, "ExtraBold"))
                .minimumScaleFactor(0.35).multilineTextAlignment(.center)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .rotationEffect(.degrees(turned ? 180 : 0))
            BigButton(title: "Speak", glyph: .speaker, amber: true, action: onSpeak)
            Pair {
                BigButton(title: "Turn it around", glyph: .rotate, prominent: false) { turned.toggle() }
                BigButton(title: "Close", glyph: .close, prominent: false) { dismiss() }
            }
        }
        .padding(24).foregroundStyle(.white).background(Color.panel)
    }
}

// MARK: Ask Cloud Help once

let googleUseNoteShort = "Free cloud tier: Google may review this text to improve its service. Don't send private IDs."
let googleUseNote = "Cloud Help currently uses Google's free Gemini tier. Google may use what is sent to improve its products, and people at Google may read it. Your saved My words are replaced with “…” before sending."

extension CloudMode {
    var title: String { switch self { case .ask: "Ask each time"; case .always: "Always"; case .never: "Never" } }
    var detail: String {
        switch self {
        case .ask: "Show what would be sent. Send only when I tap."
        case .always: "Use Cloud Help automatically when local guesses miss."
        case .never: "Nothing I say leaves this device."
        }
    }
}

/// Shows the exact request before anything leaves the device. Send passes this same `request`.
struct RescueSheet: View {
    @Environment(AppModel.self) private var m
    let request: RescueRequest
    @State private var full = false
    @State private var dataDetails = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Label("Ask Cloud Help once?", glyph: .cloud).font(.title.weight(.bold))
                    .accessibilityAddTraits(.isHeader)
                Text("Sends this text once to Google's Gemini for new guesses.").font(.title3)
                    .fixedSize(horizontal: false, vertical: true)
                VStack(alignment: .leading, spacing: 10) {
                    Text("What will be sent").font(.headline)
                    field("What you said", "“\(request.said)”")
                    if !request.turnedDown.isEmpty { field("Turned down", request.turnedDown.joined(separator: ", ")) }
                    if !request.close.isEmpty { field("Close to your word", request.close.joined(separator: ", ")) }
                    if request.hidden {
                        Label("Saved personal word hidden as “…”", glyph: .shield)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Color.chosenFg)
                            .padding(.horizontal, 10).padding(.vertical, 6)
                            .background(Color.chosen, in: Capsule())
                    }
                    DisclosureGroup("See full text", isExpanded: $full) {
                        Text(request.prompt).font(.footnote.monospaced()).textSelection(.enabled).padding(.top, 6)
                    }
                    .frame(minHeight: 44)
                }
                .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.surface, in: .rect(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.brandAccent, lineWidth: 2))

                Label("Never sent: My words, your voice, or your other lookups.", glyph: .shield)
                    .font(.subheadline).foregroundStyle(Color.muted)

                VStack(alignment: .leading, spacing: 6) {
                    Text(googleUseNoteShort).font(.subheadline).foregroundStyle(Color.muted)
                    DisclosureGroup("Data details", isExpanded: $dataDetails) {
                        Text(googleUseNote).font(.footnote).foregroundStyle(Color.muted).padding(.top, 4)
                    }
                }
                .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.surface, in: .rect(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.line, lineWidth: 1))

                BigButton(title: "Send this once", glyph: .send) { Task { await m.rescue(request) } }
                BigButton(title: "Not now", prominent: false) { m.declineRescue() }
            }
            .padding(24)
        }
        .presentationDetents([.large]).background(Color.paper)
        .interactiveDismissDisabled()
    }

    private func field(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.subheadline).foregroundStyle(Color.muted)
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
                    TextField("Add a word or name", text: $newWord, prompt: Text("Add a word or name").foregroundStyle(Color.muted)).font(.title3).submitLabel(.done).onSubmit(add)
                    Button("Add", action: add).font(.headline).disabled(newWord.trimmingCharacters(in: .whitespaces).isEmpty)
                }.frame(minHeight: 52).listLook()
            } footer: { Text("A photo makes a word easier to find. Words and photos stay on this device and are never sent.").small() }
            Section {
                if m.words.isEmpty { Text("Words you confirm with “That's it” appear here.").foregroundStyle(Color.muted).listLook() }
                ForEach(m.words, id: \.self) { w in
                    let saved = m.saved.practice[w]
                    let clue = m.clue(w)
                    VStack(alignment: .leading, spacing: 8) {
                        Button { chosen = w } label: {
                            HStack(spacing: 14) {
                                WordFace(word: w, photo: saved?.photo).frame(width: 96)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(w).font(.title2.weight(.bold))
                                    if !clue.isEmpty { Text(clue).font(.subheadline).foregroundStyle(Color.muted) }
                                }
                                Spacer(minLength: 0)
                            }
                            .contentShape(.rect)
                        }
                        .foregroundStyle(.primary)
                        .accessibilityHint("Opens it so you can say it")
                        HStack(spacing: 20) {
                            PhotoButton(word: w)
                            if saved?.photo != nil { Button("Remove photo", role: .destructive) { m.setPhoto(w, nil) }.foregroundStyle(Color.dangerFg).frame(minHeight: 44) }
                        }
                    }
                    .buttonStyle(.borderless).padding(.vertical, 4).listLook()
                        .swipeActions { Button("Remove", role: .destructive) { m.removeWord(w) } }
                }
                .onDelete { idx in idx.map { m.words[$0] }.forEach(m.removeWord) }
            }
            Section {
                if !m.words.isEmpty { NavigationLink { CardView() } label: { Label("My communication card", glyph: .card).font(.headline).frame(minHeight: 48) }.listLook() }
                NavigationLink { BackupView() } label: { Label("Back up or move my words", glyph: .shield).font(.headline).frame(minHeight: 48) }.listLook()
            }
            if !m.words.isEmpty {
                Section { Button("Clear all My words", role: .destructive) { confirmClear = true }.foregroundStyle(Color.dangerFg).listLook() }
            }
        }
        .scrollContentBackground(.hidden).background(Color.paper)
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
                            Text(mode.detail).font(.footnote).foregroundStyle(Color.muted)
                        }
                        .frame(minHeight: 52, alignment: .leading)
                        .tag(mode)
                    }
                } label: { Text("Cloud Help") }
                .pickerStyle(.inline).labelsHidden().listLook()
            } header: { SectionTitle(text: "Cloud Help", glyph: .cloud) } footer: {
                Text("Cloud Help sends what you said to Google's Gemini only when local guesses miss. Your saved words and voice are never sent. " + googleUseNoteShort).small()
            }
            Section {
                Picker(selection: $m.language) {
                    ForEach(LanguagePref.allCases, id: \.self) { Text($0.label).frame(minHeight: 44).tag($0) }
                } label: { Text("Language") }
                .pickerStyle(.navigationLink).listLook()
            } header: { SectionTitle(text: "Language", glyph: .globe) } footer: {
                Text("For guesses, the voice and the microphone. You can always type in any language." + (m.speaker.hasLanguage ? "" : " This device has no voice for that language. Add one in Settings, Accessibility.")).small()
            }
            Section {
                Group {
                Label(m.localStatus, glyph: m.ai.deviceReady ? .done : .info)
                Text("Guesses run on this device first. Cloud Help is used only as you set it above.")
                    .small()
                }.listLook()
            } header: { SectionTitle(text: "On this device", glyph: .device) }
            Section {
                Group {
                Text("Wordbridge helps in conversation. It is not a medical device and doesn't replace a speech therapist or a doctor. Nothing is spoken until you tap.")
                Link("Privacy policy", destination: URL(string: "https://wordbridge-hybrid-cxeg.web.app/privacy.html")!)
                Link("Report a wrong or harmful answer", destination: URL(string: "https://github.com/Sahvendra7/wordbridge/issues/new")!)
                Text("Reports open a public page in your browser. Leave out names and private details.").small()
                LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                #if DEBUG
                NavigationLink("Benchmark (40 cues)") { EvalView() }
                #endif
                }.listLook()
            } header: { SectionTitle(text: "About", glyph: .info) }
        }
        .scrollContentBackground(.hidden).background(Color.paper)
        .navigationTitle("Settings")
    }
}
