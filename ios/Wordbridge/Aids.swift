import SwiftUI
import UniformTypeIdentifiers
import WordbridgeCore

// Small pieces the tools share.

/// A plain card with a visible edge.
struct Panel<Content: View>: View {
    var edge = Color.hair, fill = Color.surface
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 12) { content }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(fill, in: .rect(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(edge, lineWidth: 1.5))
    }
}
struct Heading: View {
    let text: String; var glyph: Glyph? = nil
    init(_ text: String, _ glyph: Glyph? = nil) { self.text = text; self.glyph = glyph }
    var body: some View {
        HStack(spacing: 10) { if let glyph { GlyphIcon(glyph).foregroundStyle(Color.brandAccent) }; Text(text).font(.atkinson(23, .title2, "Bold")) }
            .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
    }
}
extension EnvironmentValues { @Entry var paired = false }
/// Side by side, or stacked when the text is large.
struct Pair<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var size
    @ViewBuilder var content: Content
    var body: some View {
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 10)) : AnyLayout(HStackLayout(spacing: 10))
        layout { content }.environment(\.paired, !size.isAccessibilitySize).fixedSize(horizontal: false, vertical: true)
    }
}
/// Text shown full screen for the other person.
struct Large: Identifiable { let text: String, say: String; var id: String { text }; init(_ text: String, say: String? = nil) { self.text = text; self.say = say ?? text } }
extension View {
    func showLarge(_ item: Binding<Large?>, _ speaker: Speaker) -> some View { fullScreenCover(item: item) { l in ShowLargeView(text: l.text) { speaker.speak(l.say) } } }
    func field() -> some View {
        padding(14).background(Color.surface, in: .rect(cornerRadius: 14)).overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Color.line, lineWidth: 1.5))
    }
}
struct SayRow: View {
    @Environment(AppModel.self) private var m
    let text: String; @Binding var large: Large?
    var body: some View {
        Panel(edge: .line) {
            Text(text).font(.atkinson(20, .title3, "SemiBold"))
            Pair {
                BigButton(title: "Speak", glyph: .speaker) { m.speaker.speak(text) }
                BigButton(title: "Show large", glyph: .expand, prominent: false) { large = Large(text) }
            }
        }
    }
}
struct ShareButton: View {
    let text: String
    var body: some View {
        ShareLink(item: text) {
            HStack(spacing: 10) { GlyphIcon(.share, size: 26); Text("Share as text").font(.atkinson(20, .title3, "Bold")) }.frame(maxWidth: .infinity, minHeight: 60)
        }
        .buttonStyle(PlankStyle())
    }
}
/// A row that looks like a big quiet button and opens a screen.
struct OpenRow<Destination: View>: View {
    let title: String, glyph: Glyph; @ViewBuilder var destination: Destination
    var body: some View {
        NavigationLink { destination } label: {
            HStack(spacing: 10) { GlyphIcon(glyph, size: 26); Text(title).font(.atkinson(20, .title3, "SemiBold")).multilineTextAlignment(.center) }
                .padding(.horizontal, 16).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 60)
        }
        .buttonStyle(FlatStyle())
    }
}

// MARK: Pictures

struct PicturesView: View {
    @Environment(AppModel.self) private var m
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var pack = 0
    @State private var said: Tile?
    @State private var large: Large?

    var body: some View {
        Column {
            Text("Tap a picture to say it out loud. Works offline.").font(.title3).foregroundStyle(Color.muted)
            FlowLayout(spacing: 8) {
                ForEach(Array(boardPacks.enumerated()), id: \.element.id) { i, p in
                    let on = i == pack
                    Button { pack = i; said = nil } label: { ChipLabel(text: p.label, glyph: .named(p.icon), on: on) }
                        .buttonStyle(FlatStyle(fill: on ? .brandAccent : .surface, ink: on ? .onAccent : .primary, edge: on ? .brandAccent : .line, radius: 24))
                        .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            if let t = said {
                SayRow(text: t.spoken, large: $large)
                if let cue = t.cue, !cue.isEmpty { BigButton(title: "Find a related word", glyph: .search, prominent: false) { m.reset(); m.text = cue; dismiss() } }
            }
            LazyVGrid(columns: [GridItem(.adaptive(minimum: typeSize.isAccessibilitySize ? 260 : 150), spacing: 10)], spacing: 10) {
                ForEach(boardPacks[pack].tiles) { t in
                    let on = said == t, urgent = t.urgent == true
                    Button { said = t; m.speaker.speak(t.spoken) } label: {
                        VStack(spacing: 8) {
                            GlyphIcon(.named(t.icon), on ? .solid : .soft, size: 44).foregroundStyle(on ? Color.chosenFg : urgent ? Color.dangerFg : Color.brandAccent)
                            Text(t.label).font(.headline).multilineTextAlignment(.center)
                        }
                        .padding(10).frame(maxWidth: .infinity, minHeight: 112, maxHeight: .infinity)
                    }
                    .buttonStyle(FlatStyle(fill: on ? .chosen : .surface, ink: on ? .chosenFg : .primary, edge: on ? .chosenBorder : urgent ? .dangerFg : .line, width: on ? 3 : 1.5))
                    .accessibilityAddTraits(on ? .isSelected : []).accessibilityHint("Says: \(t.spoken)")
                }
            }
            PainCheck(large: $large)
        }
        .navigationTitle("Pictures").navigationBarTitleDisplayMode(.inline)
        .showLarge($large, m.speaker)
    }
}

/// How bad, then where: one sentence for the nurse or doctor. No AI, nothing sent.
struct PainCheck: View {
    @Binding var large: Large?
    @State private var level: PainLevel?
    @State private var area: BodyArea?
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        Panel {
            Heading("How bad is the pain?", .pain)
            Text("Tap how it feels, then where. Wordbridge makes a sentence for the nurse or doctor.").foregroundStyle(Color.muted)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: typeSize.isAccessibilitySize ? 240 : 135), spacing: 10)], spacing: 10) {
                ForEach(painLevels) { l in
                    let on = level == l
                    Button { level = l; if l.id == "none" { area = nil } } label: {
                        VStack(spacing: 4) {
                            GlyphIcon(.named(l.icon), on ? .solid : .soft, size: 36).foregroundStyle(on ? Color.chosenFg : Color.brandAccent)
                            Text("\(l.label) (\(l.scale))").font(.headline).multilineTextAlignment(.center)
                        }
                        .padding(8).frame(maxWidth: .infinity, minHeight: 88, maxHeight: .infinity)
                    }
                    .buttonStyle(FlatStyle(fill: on ? .chosen : .paper, ink: on ? .chosenFg : .primary, edge: on ? .chosenBorder : .line, width: on ? 3 : 1.5))
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            if let level {
                if level.id != "none" {
                    Text("Where is it?").font(.headline)
                    FlowLayout(spacing: 8) {
                        ForEach(bodyAreas) { b in
                            let on = area == b
                            Button { area = on ? nil : b } label: {
                                HStack(spacing: 8) { BodyMark(at: b.at).frame(width: 28, height: 28); Text(b.label).font(.atkinson(17, .body, "SemiBold")) }.padding(.horizontal, 14).frame(minHeight: 52)
                            }
                            .buttonStyle(FlatStyle(fill: on ? .chosen : .paper, ink: on ? .chosenFg : .primary, edge: on ? .chosenBorder : .line, width: on ? 3 : 1.5, radius: 26))
                            .accessibilityAddTraits(on ? .isSelected : [])
                        }
                    }
                }
                SayRow(text: painSentence(level, area), large: $large)
            }
        }
    }
}
/// A small figure with a mark on the part that hurts.
struct BodyMark: View {
    let at: [Double]
    var body: some View {
        Canvas { ctx, size in
            ctx.scaleBy(x: size.width / 24, y: size.height / 24)
            let figure = Path(drawing: "M9.4 8.4L14.6 8.4M9.4 8.4L6.2 13M14.6 8.4L17.8 13M9.4 8.4L9.4 22M14.6 8.4L14.6 22M9.4 14.5L14.6 14.5")
            ctx.stroke(figure, with: .foreground, style: .init(lineWidth: 1.5, lineCap: .round))
            ctx.stroke(Path(ellipseIn: CGRect(x: 9.6, y: 1.4, width: 4.8, height: 4.8)), with: .foreground, lineWidth: 1.5)
            let mark = Path(ellipseIn: CGRect(x: at[0] - 2.9, y: at[1] - 2.9, width: 5.8, height: 5.8))
            ctx.fill(mark, with: .color(.amber)); ctx.stroke(mark, with: .color(.ink), lineWidth: 0.8)
        }
        .accessibilityHidden(true)
    }
}

// MARK: Talk with me

struct PartnerCoachingView: View {
    @Environment(AppModel.self) private var m
    @State private var large: Large?

    var body: some View {
        Column {
            Text("Show this screen to a doctor, clerk, or family member.").font(.title3).foregroundStyle(Color.muted)
            Heading("Tap to answer")
            ForEach(quickAnswers, id: \.label) { a in
                Button { m.speaker.speak(a.spoken); large = Large(a.label, say: a.spoken) } label: {
                    HStack { Text(a.label).font(.atkinson(23, .title2, "Bold")).multilineTextAlignment(.leading); Spacer(); GlyphIcon(.speaker).foregroundStyle(Color.brandAccent) }
                        .padding(.horizontal, 18).padding(.vertical, 12).frame(maxWidth: .infinity, minHeight: 72)
                }
                .buttonStyle(FlatStyle()).accessibilityHint("Says it and shows it large")
            }
            Heading("Three ways to help")
            ForEach(waysToHelp, id: \.title) { w in
                VStack(alignment: .leading, spacing: 4) { Text(w.title).font(.headline); Text(w.detail).foregroundStyle(Color.muted) }.accessibilityElement(children: .combine)
            }
            WriteItDown()
            HoldNumber(large: $large)
            OpenRow(title: "Open Emergency ID", glyph: .emergency) { EmergencyIDView() }
        }
        .navigationTitle("How to talk with me").navigationBarTitleDisplayMode(.inline)
        .showLarge($large, m.speaker)
    }
}

/// Long instructions as short points. Kept in memory only while this screen is open.
struct WriteItDown: View {
    @Environment(AppModel.self) private var m
    @State private var said = ""
    var body: some View {
        let notes = shortNotes(said)
        Panel {
            Heading("Write it down for me", .pencil)
            Text("Type or paste instructions here. Wordbridge splits them into short points on this device.").foregroundStyle(Color.muted)
            TextField("Instructions", text: $said, prompt: Text("Medicine dose, clinic room, follow-up time…").foregroundStyle(Color.muted), axis: .vertical).lineLimit(3...10).accessibilityLabel("Instructions").field()
            Button(said.isEmpty ? "Show an example" : "Clear") {
                said = said.isEmpty ? "Take 2 tablets of metformin 500 mg after breakfast and dinner, and come back to the clinic next Tuesday if you feel dizzy." : ""
            }
            .font(.headline).frame(minHeight: 44)
            ForEach(notes.points, id: \.self) { p in
                Button { m.speaker.speak(p.text, slowly: true) } label: {
                    HStack(spacing: 12) {
                        GlyphIcon(.named(p.icon), .soft, size: 30).foregroundStyle(Color.brandAccent)
                        Text(marked(p.text, notes.facts.map(\.text))).multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                        GlyphIcon(.speaker).foregroundStyle(Color.brandAccent)
                    }
                    .padding(.horizontal, 14).padding(.vertical, 10).frame(maxWidth: .infinity, minHeight: 60)
                }
                .buttonStyle(FlatStyle(fill: .paper))
            }
            if notes.more { Text("Showing the first 8 points. Split very long instructions into two parts to see the rest.").font(.subheadline) }
            if !notes.points.isEmpty { Text("Tap a point to hear it read slowly.").small() }
        }
    }
    /// The doses, times and places in bold.
    private func marked(_ text: String, _ facts: [String]) -> AttributedString {
        var out = AttributedString(text)
        for f in facts { if let r = out.range(of: f, options: .caseInsensitive) { out[r].font = .atkinson(18, .body, "ExtraBold") } }
        return out
    }
}

struct HoldNumber: View {
    @Environment(AppModel.self) private var m
    @Binding var large: Large?
    @State private var number = ""
    var body: some View {
        Panel {
            Heading("Hold a number", .hash)
            Text("Type a phone number, code or address. See it large, or hear it one digit at a time.").foregroundStyle(Color.muted)
            TextField("Number, code or address", text: $number, prompt: Text("Example: 482910").foregroundStyle(Color.muted)).font(.title2).autocorrectionDisabled().accessibilityLabel("Number, code or address").field()
            if !number.trimmingCharacters(in: .whitespaces).isEmpty {
                Text(spacedNumber(number)).font(.atkinson(32, .largeTitle, "Bold")).multilineTextAlignment(.center).frame(maxWidth: .infinity)
                BigButton(title: "Read digit by digit", glyph: .speaker) { m.speaker.speak(spokenNumber(number), slowly: true) }
                Pair {
                    BigButton(title: "Show large", glyph: .expand, prominent: false) { large = Large(spacedNumber(number).replacingOccurrences(of: "  ·  ", with: "\n"), say: spokenNumber(number)) }
                    BigButton(title: "Clear", prominent: false) { number = "" }
                }
            }
        }
    }
}

// MARK: Emergency ID

struct EmergencyIDView: View {
    @Environment(AppModel.self) private var m
    @State private var draft: [String: String] = [:]
    @State private var large: Large?

    var body: some View {
        let say = emergencySpeech(m.saved.emergency)
        Column {
            Text("Works offline. Kept on this device and never sent.").font(.title3).foregroundStyle(Color.muted)
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 10) { GlyphIcon(.emergency, .solid, size: 28); Text("I have aphasia. My thinking is intact.").font(.atkinson(23, .title2, "Bold")) }.accessibilityElement(children: .combine)
                Text("I have trouble speaking or finding words. Please stay calm, give me extra time, and ask yes-or-no questions.")
                ForEach(emergencyFields, id: \.key) { f in
                    if let v = m.saved.emergency[f.key]?.trimmingCharacters(in: .whitespacesAndNewlines), !v.isEmpty {
                        VStack(alignment: .leading, spacing: 2) { Text(f.name).font(.subheadline); Text(v).font(.atkinson(20, .title3, "Bold")) }.accessibilityElement(children: .combine)
                    }
                }
            }
            .foregroundStyle(Color.dangerFg).padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.dangerBg, in: .rect(cornerRadius: 18)).overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.dangerFg, lineWidth: 1.5))
            BigButton(title: "Speak my message", glyph: .speaker) { m.speaker.speak(say); UIImpactFeedbackGenerator(style: .heavy).impactOccurred() }
            BigButton(title: "Show large", glyph: .expand, prominent: false) { large = Large(say) }
            Heading("My details", .pencil)
            Text("Fill in what you want people to see. It saves as you type.").foregroundStyle(Color.muted)
            ForEach(emergencyFields, id: \.key) { f in
                VStack(alignment: .leading, spacing: 6) {
                    Text(f.name).font(.headline).accessibilityHidden(true)
                    TextField(f.name, text: Binding { draft[f.key] ?? "" } set: { draft[f.key] = String($0.prefix(180)); m.setEmergency(draft) }, prompt: Text(""), axis: .vertical).font(.title3).accessibilityLabel(f.name).field()
                }
            }
        }
        .navigationTitle("Emergency ID").navigationBarTitleDisplayMode(.inline)
        .onAppear { draft = m.saved.emergency }
        .showLarge($large, m.speaker)
    }
}

// MARK: For other people: the card and the therapist's summary. Made on this device; the person chooses who sees them.

struct CardView: View {
    @Environment(AppModel.self) private var m
    @State private var note = ""
    var body: some View {
        Column {
            Text("Kept on this device. It goes only where you share it.").font(.title3).foregroundStyle(Color.muted)
            VStack(alignment: .leading, spacing: 6) {
                Text("How to help me").font(.headline).accessibilityHidden(true)
                TextField("How to help me", text: $note, prompt: Text("Please give me time to find the word.").foregroundStyle(Color.muted), axis: .vertical).font(.title3).lineLimit(2...5).accessibilityLabel("How to help me").field()
            }
            ForEach(m.words, id: \.self) { w in
                Panel(edge: .line) {
                    HStack(spacing: 14) {
                        WordFace(word: w, photo: m.saved.practice[w]?.photo).frame(width: 88)
                        VStack(alignment: .leading, spacing: 2) { Text(w).font(.atkinson(23, .title2, "Bold")); let clue = m.clue(w); if !clue.isEmpty { Text(clue).small() } }
                    }
                    ForEach(m.saved.practice[w]?.phrases ?? [], id: \.self) { Text("“\($0)”") }
                }
                .accessibilityElement(children: .combine)
            }
            Heading("When a conversation gets stuck")
            ForEach(whenStuck, id: \.self) { t in BigButton(title: t, glyph: .speaker, prominent: false) { m.speaker.speak(t) } }
            ShareButton(text: cardText(m.words, m.saved.practice, note: note, day: localDay(Date().timeIntervalSince1970 * 1000)))
        }
        .navigationTitle("My communication card").navigationBarTitleDisplayMode(.inline)
        .onAppear { note = m.saved.cardNote ?? "" }
        .onChange(of: note) { _, t in if t != m.saved.cardNote ?? "" { m.setCardNote(t) } }
    }
}

struct SummaryView: View {
    @Environment(AppModel.self) private var m
    private func shown(_ day: String) -> String { (try? Date(day + "T12:00:00Z", strategy: .iso8601))?.formatted(date: .abbreviated, time: .omitted) ?? day }
    var body: some View {
        let (rows, days) = practiceSummary(m.words, m.saved.practice)
        Column {
            Text("Made on this device. Nothing is sent. You choose who sees it.").font(.title3).foregroundStyle(Color.muted)
            if rows.isEmpty { Text("Nothing to show yet. Practise a word first.") } else {
                ForEach(rows, id: \.word) { r in
                    Panel(edge: .line) {
                        Text(r.word).font(.atkinson(23, .title2, "Bold"))
                        Text("Said alone \(r.alone), with a hint \(r.helped), not yet \(r.missed)")
                        Text("Last practised \(shown(r.last))").small()
                    }
                    .accessibilityElement(children: .combine)
                }
                Heading("Recent practice days")
                VStack(alignment: .leading, spacing: 4) { ForEach(days, id: \.self) { Text(shown($0)) } }
                Text("You mark each word yourself. This is a record of practice at home, not a test or a diagnosis.").small()
                ShareButton(text: summaryText(rows, days))
            }
        }
        .navigationTitle("Practice summary").navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: Back up or move my words

private struct LockedFile: FileDocument {
    static let readableContentTypes = [UTType.data]
    let data: Data
    init(_ data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}

/// The passphrase shows while it is typed: a typing slip would lock the backup for good.
struct BackupView: View {
    @Environment(AppModel.self) private var m
    @State private var pass = ""
    @State private var file: LockedFile?
    @State private var saving = false
    @State private var opening = false
    var body: some View {
        let ready = pass.trimmingCharacters(in: .whitespacesAndNewlines).count >= 8 && !m.backingUp
        Column {
            Text("Saves your words, clues, photos and practice in one locked file. Nothing is sent. The web and Android versions can open it too. Write the passphrase down: without it, nobody can open the file.")
            VStack(alignment: .leading, spacing: 6) {
                Text("Passphrase, 8 letters or more").font(.headline).accessibilityHidden(true)
                TextField("Passphrase, 8 letters or more", text: $pass, prompt: Text("")).font(.title3).autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.done).accessibilityLabel("Passphrase, 8 letters or more").field()
            }
            if m.backingUp { HStack(spacing: 12) { ProgressView(); Text("Working…").font(.headline) }.frame(maxWidth: .infinity, minHeight: 56) }
            if let note = m.backupNote { Banner(text: note) }
            Group {
                if !m.words.isEmpty { BigButton(title: "Save a backup", glyph: .download) { Task { if let data = await m.sealWords(pass) { file = LockedFile(data); saving = true } } } }
                BigButton(title: "Restore a backup", prominent: false) { opening = true }
            }
            .disabled(!ready).opacity(ready ? 1 : 0.5)
        }
        .navigationTitle("Back up or move my words").navigationBarTitleDisplayMode(.inline)
        .fileExporter(isPresented: $saving, document: file, contentType: .data, defaultFilename: "my-words-\(localDay(Date().timeIntervalSince1970 * 1000)).wordbridge") { r in
            if case .success = r { m.backupSaved(true); pass = "" } else { m.backupSaved(false) }
            file = nil
        }
        .fileImporter(isPresented: $opening, allowedContentTypes: [.data]) { r in
            if case .success(let url) = r { Task { await m.restoreWords(from: url, passphrase: pass) } }
        }
        .onChange(of: m.backupNote) { _, n in if let n { AccessibilityNotification.Announcement(n).post() } }
    }
}
