import SwiftUI
import WordbridgeCore

// MARK: Write a message

struct MessageView: View {
    @Environment(AppModel.self) private var m
    @AppStorage("wordbridge.aiNote") private var aiNote = false
    @FocusState private var typing: Bool
    private let note = "Written with AI help."

    var body: some View {
        @Bindable var m = m
        Column {
            if m.messagePhase == .results { results } else if m.messagePhase == .thinking {
                VStack(spacing: 16) {
                    Bridge(planks: Array(repeating: .said, count: 5), laying: true)
                    Text("Writing my message…").font(.title.weight(.bold))
                    Text("Please give me a moment.").font(.title3).foregroundStyle(Color.muted)
                    Button("Stop") { m.stopMessage() }.font(.title3).frame(minHeight: 48)
                }
                .frame(maxWidth: .infinity).padding(.top, 80)
            } else {
                Text("Put down any words you have. Order and spelling don't matter.").font(.title3).foregroundStyle(Color.muted)
                if case .problem(let why) = m.messagePhase {
                    Banner(text: why)
                }
                MicButton()
                TextField("Your words", text: $m.messageText, prompt: Text("doctor tomorrow late bus sorry").foregroundStyle(Color.muted), axis: .vertical)
                    .font(.title2).lineLimit(3...8).focused($typing).padding(14)
                    .background(Color.surface, in: .rect(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(typing ? Color.brandAccent : Color.line, lineWidth: 2))
                BigButton(title: "Write it for me", glyph: .message, amber: true) { typing = empty; if !empty { Task { await m.writeMessage() } } }
            }
        }
        .navigationTitle("Write a message").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // Return adds a line, so without this large text hides the main button behind the keyboard.
            ToolbarItemGroup(placement: .keyboard) { Spacer(); Button("Done") { typing = false }.font(.headline) }
        }
        .sheet(item: $m.pendingMessage) { r in
            SendOnceSheet(what: "write your message", said: r.said, hidden: !r.names.isEmpty, prompt: r.prompt) { await m.sendMessage(r) } cancel: { m.pendingMessage = nil }
        }
        .onChange(of: m.listener.text) { _, t in if !t.isEmpty { m.messageText = t } }
        .onChange(of: m.messagePhase) { _, p in
            switch p {
            case .results: AccessibilityNotification.Announcement("\(m.messages.count) messages. Check before you send.").post()
            case .thinking: AccessibilityNotification.Announcement("Writing my message").post()
            case .problem(let why): AccessibilityNotification.Announcement(why).post()
            case .idle: break
            }
        }
        .onDisappear {
            // What was said here must not reappear in the word box, or the other way round.
            if m.listener.state == .listening { Task { await m.listener.stop() } }
            if m.messagePhase == .thinking { m.stopMessage() }
        }
    }

    private var empty: Bool { m.messageText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    @ViewBuilder private var results: some View {
        Text("Which one says it?").font(.largeTitle.weight(.bold)).accessibilityAddTraits(.isHeader)
        if let s = m.messageSource { SourceBadge(source: s, ms: 0) }
        Text("AI wrote these from your words: “\(m.messageText)”. Check them before you send.").font(.title3).foregroundStyle(Color.muted)
        SafetyNote(level: m.messageSafety)
        Toggle("Add “\(note)”", isOn: $aiNote).font(.body).frame(minHeight: 48)
        ForEach(m.messages, id: \.label) { o in
            let full = aiNote ? o.text + "\n\n" + note : o.text
            VStack(alignment: .leading, spacing: 12) {
                Text(o.label).font(.headline).foregroundStyle(Color.muted)
                Text(o.text).font(.title2).textSelection(.enabled)
                if o.addedNumber { Banner(text: "This has a number you didn't write. Check it.", glyph: .hash, warn: true) }
                Pair {
                    Button { m.speaker.speak(o.text) } label: { Label("Say it", glyph: .speaker).frame(maxWidth: .infinity, minHeight: 44) }
                    ShareLink(item: full) { Label("Send or copy", glyph: .share).frame(maxWidth: .infinity, minHeight: 44) }
                }
                .buttonStyle(.bordered).font(.headline)
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.surface, in: .rect(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.hair, lineWidth: 1.5))
        }
        if m.messageSource == .onDevice, m.cloudMode != .never, m.ai.online {
            BigButton(title: "Ask Cloud Help instead", glyph: .cloud, prominent: false) { Task { await m.askCloudForMessage() } }
        }
        BigButton(title: "Change my words", glyph: .pencil, prominent: false) { m.stopMessage() }
        Button("Start over") { m.clearMessage() }.font(.body).foregroundStyle(Color.muted).frame(minHeight: 44)
    }
}

extension MessageRequest: @retroactive Identifiable { public var id: String { prompt } }
extension PhraseRequest: @retroactive Identifiable { public var id: String { prompt } }

/// Shows the exact text before anything leaves the device. `send` must pass the same request.
struct SendOnceSheet: View {
    let what: String, said: String, hidden: Bool, prompt: String
    let send: () async -> Void, cancel: () -> Void
    @State private var full = false

    var body: some View {
        Column {
            Label("Ask Cloud Help once?", glyph: .cloud).font(.title.weight(.bold)).accessibilityAddTraits(.isHeader)
            Text("Sends this text once to Google's Gemini to \(what).").font(.title3)
            VStack(alignment: .leading, spacing: 10) {
                Text("What will be sent").font(.headline)
                Text("“\(said)”").font(.title3)
                if hidden {
                    Label("Your private words are hidden. This device puts them back.", glyph: .shield)
                        .font(.subheadline.weight(.semibold)).foregroundStyle(Color.chosenFg)
                }
                DisclosureGroup("See full text", isExpanded: $full) {
                    Text(prompt).font(.footnote).textSelection(.enabled).padding(.top, 6)
                }
                .frame(minHeight: 44)
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.surface, in: .rect(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Color.brandAccent, lineWidth: 2))
            Text(googleUseNoteShort).font(.subheadline).foregroundStyle(Color.muted)
            BigButton(title: "Send this once", glyph: .send) { Task { await send() } }
            BigButton(title: "Not now", prominent: false) { cancel() }
        }
        .interactiveDismissDisabled()
    }
}

// MARK: Practise my words

struct PracticeView: View {
    @Environment(AppModel.self) private var m
    @Environment(\.dismiss) private var dismiss
    @State private var session: [String] = []
    @State private var at = 0
    @State private var hints = 0
    @State private var shown = false
    /// They said it before seeing it.
    @State private var said = false

    var body: some View {
        Column {
            if m.words.isEmpty {
                Text("Nothing to practise yet").font(.title.weight(.bold))
                Text("Words you save in My words come here, with your own description as the clue.").font(.title3).foregroundStyle(Color.muted)
            } else if at < session.count { bridge; card(session[at]) } else if !session.isEmpty {
                Text("Done for now").font(.largeTitle.weight(.bold)).accessibilityAddTraits(.isHeader)
                bridge
                Text("You practised \(session.count) word\(session.count == 1 ? "" : "s").").font(.title3)
                group("Said with no hint", session.filter(m.saidAlone))
                group("Coming back next time", session.filter { !m.saidAlone($0) })
                let known = m.words.filter(m.saidAlone).count
                Text("All my words").font(.title2.weight(.bold)).accessibilityAddTraits(.isHeader)
                ProgressView(value: Double(known), total: Double(max(1, m.words.count))).tint(Color.amber).scaleEffect(y: 3).padding(.vertical, 6).accessibilityHidden(true)
                Text("\(known) of \(m.words.count) said with no hint the last time you practised them.").font(.body)
                OpenRow(title: "Summary for my therapist", glyph: .share) { SummaryView() }
                Text("This is practice, not speech therapy.").font(.body).foregroundStyle(Color.muted)
                BigButton(title: "Practise again", glyph: .practice) { start() }
            }
        }
        .id("\(at) of \(session.count)") // each card, and the end, starts at the top
        .navigationTitle("Practise my words").navigationBarTitleDisplayMode(.inline)
        .onAppear { if session.isEmpty { start() } }
    }

    private func start() { session = practiceOrder(m.words, m.saved.practice, now: Date().timeIntervalSince1970 * 1000); at = 0; hints = 0; shown = false }
    /// Ends early, with what was done so far.
    private func stop() { if at == 0 { dismiss() } else { session = Array(session.prefix(at)) } }

    private var bridge: some View { Bridge(planks: session.enumerated().map { i, w in i >= at ? .gap : m.saidAlone(w) ? .said : .helped }) }
    @ViewBuilder private func group(_ title: String, _ words: [String]) -> some View {
        if !words.isEmpty {
            Text(title).font(.title2.weight(.bold)).accessibilityAddTraits(.isHeader)
            Shelf(words: words, hint: "Says the word") { m.speaker.speak($0) }
        }
    }

    private func answer(_ word: String, saidIt: Bool) {
        _ = m.practised(word, saidIt: saidIt, hints: hints)
        at += 1; hints = 0; shown = false
    }

    @ViewBuilder private func card(_ word: String) -> some View {
        let photo = m.saved.practice[word]?.photo.flatMap(UIImage.init(data:))
        let c = practiceCard(word, cue: m.saved.practice[word]?.cue ?? "", photo: photo != nil)
        Text("Word \(at + 1) of \(session.count)").font(.headline).foregroundStyle(Color.muted)
        VStack(alignment: .leading, spacing: 12) {
            if let photo { Image(uiImage: photo).resizable().scaledToFit().frame(maxWidth: .infinity, maxHeight: 260).clipShape(.rect(cornerRadius: 12)).accessibilityLabel("Your photo for this word") }
            Text("What is this word?").font(.headline).foregroundStyle(Color.muted)
            if !c.clue.isEmpty { Text(c.clue).font(.title.weight(.semibold)) }
            ForEach(c.hints.prefix(hints), id: \.self) { Text($0).font(.title2) }
            if !shown, hints > 0 || c.clue == firstHint(word) {
                BigButton(title: "Hear the first sound", glyph: .speaker, prominent: false) { m.speaker.speak(spokenCue(word, english: m.language.english), slowly: true) }
            }
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.surface, in: .rect(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.brandAccent, lineWidth: 2))

        if shown {
            Text(word).font(.atkinson(40, .largeTitle, "ExtraBold")).foregroundStyle(Color.chosenFg)
                .padding(20).frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.chosen, in: .rect(cornerRadius: 18))
                .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.chosenBorder, lineWidth: 2))
            Pair {
                BigButton(title: "Hear it", glyph: .speaker, prominent: false) { m.speaker.speak(word) }
                BigButton(title: "Hear it slowly", glyph: .speaker, prominent: false) { m.speaker.speak(word, slowly: true) }
            }
            Text("Now say it in a sentence.").font(.title3)
            ForEach((m.saved.practice[word]?.phrases ?? []).prefix(2), id: \.self) { t in BigButton(title: t, glyph: .speaker, prominent: false) { m.speaker.speak(t) } }
            if said {
                BigButton(title: "Yes, I said it", glyph: .check) { answer(word, saidIt: true) }
                BigButton(title: "Not quite", prominent: false) { answer(word, saidIt: false) }
            } else {
                BigButton(title: "Next", glyph: .next) { answer(word, saidIt: false) }
            }
        } else {
            BigButton(title: "I said it", glyph: .check) { said = true; reveal(word) }
            if hints < c.hints.count {
                BigButton(title: "Give me a hint", glyph: .lightbulb, prominent: false) {
                    AccessibilityNotification.Announcement(c.hints[hints]).post()
                    hints += 1
                }
            } else {
                BigButton(title: "Show the word", glyph: .eye, prominent: false) { said = false; reveal(word) }
            }
        }
        Button("Stop here", action: stop).font(.title3).frame(maxWidth: .infinity, minHeight: 48)
    }

    private func reveal(_ word: String) { shown = true; AccessibilityNotification.Announcement("The word is \(word)").post() }
}
