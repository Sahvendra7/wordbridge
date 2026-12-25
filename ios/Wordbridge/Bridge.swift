import ImageIO
import PhotosUI
import SwiftUI
import WordbridgeCore

/// A dashed plank is a word still to find, an amber one is a word that was said, and a blue one with a prop needed some help (web/src/bridge.ts).
enum Plank { case said, helped, gap }

/// The same arch as the web drawing, 480 wide, cut into planks that follow its curve.
private struct Deck {
    struct Part { let outline: Path, line: Path, at: CGPoint, width: CGFloat }
    static let left: CGFloat = 60, right: CGFloat = 420, base: CGFloat = 118, thick: CGFloat = 17
    let parts: [Part], joints: [CGPoint], beam: Path

    /// Fewer planks make a flatter arch, so the deck always meets the banks. The plank at `wide` is longer, to leave room for a word.
    init(_ n: Int, wide: Int) {
        let span = Self.right - Self.left, height = 14 * CGFloat(min(4, max(0, n - 1)))
        func y(_ x: CGFloat) -> CGFloat { let t = (x - Self.left) / span; return Self.base - 4 * height * t * (1 - t) }
        func slope(_ x: CGFloat) -> CGFloat { -4 * height * (1 - 2 * (x - Self.left) / span) / span }
        func curve(_ a: CGFloat, _ b: CGFloat, by d: CGFloat, into p: inout Path) {
            let mid = (a + b) / 2, from = CGPoint(x: a, y: y(a) + d)
            if p.isEmpty { p.move(to: from) } else { p.addLine(to: from) }
            p.addQuadCurve(to: CGPoint(x: b, y: y(b) + d), control: CGPoint(x: mid, y: y(a) + slope(a) * (mid - a) + d))
        }
        let weights = (0..<n).map { $0 == wide ? CGFloat(2.2) : 1 }, total = max(1, weights.reduce(0, +))
        var ends = [Self.left]
        for w in weights { ends.append(ends.last! + span * w / total) }
        parts = weights.indices.map { i in
            let a = ends[i] + 2.5, b = ends[i + 1] - 2.5, x = (a + b) / 2
            var outline = Path(), line = Path()
            curve(a, b, by: -Self.thick / 2, into: &outline); curve(b, a, by: Self.thick / 2, into: &outline); outline.closeSubpath()
            curve(a, b, by: 0, into: &line)
            return Part(outline: outline, line: line, at: CGPoint(x: x, y: y(x)), width: b - a)
        }
        joints = ends.map { CGPoint(x: $0, y: y($0)) }
        var under = Path(); curve(Self.left - 8, Self.right + 8, by: Self.thick / 2 + 5, into: &under); beam = under
    }
}

/// Decoration only: the text beside it always says the same thing. `word`: the middle plank is longer and shows it.
/// `scene`: water and hills that run to the edges, for the indigo top of Home. `laying`: waiting for an answer. `drop`: the last gap was just filled.
struct Bridge: View {
    let planks: [Plank]
    var word: String? = nil, scene = false, laying = false, drop = false
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var moved = false
    @Environment(\.horizontalSizeClass) private var size
    private var tall: CGFloat { size == .regular ? 220 : 150 }

    var body: some View {
        let middle = planks.count / 2
        let deck = Deck(planks.count, wide: word == nil ? -1 : middle)
        let top: CGFloat = scene ? 0 : 24, height: CGFloat = scene ? 178 : 134
        GeometryReader { g in
            let u = scene ? tall / height : g.size.width / 480
            let place = CGAffineTransform(translationX: (g.size.width - 480 * u) / 2, y: -top * u).scaledBy(x: u, y: u)
            ZStack(alignment: .topLeading) {
                Canvas { ctx, _ in ctx.concatenate(place); land(ctx, deck) }
                ForEach(planks.indices, id: \.self) { i in
                    let falling = drop && i == middle && !moved && !still, faint = laying && !moved && !still
                    plank(planks[i], deck.parts[i], place, u, word: i == middle ? word : nil)
                        .offset(y: falling ? -44 * u : 0)
                        .opacity(falling ? 0 : faint ? 0.25 : 1)
                        .animation(still ? nil : laying ? .easeInOut(duration: 1.1).repeatForever().delay(Double(i) * 0.22) : .spring(duration: 0.6, bounce: 0.25).delay(0.25), value: moved)
                }
            }
        }
        .frame(maxWidth: scene ? .infinity : 440).frame(height: scene ? tall + 34 : nil) // the card on Home covers the last 34
        .aspectRatio(scene ? nil : 480 / height, contentMode: .fit)
        .frame(maxWidth: .infinity)
        .onAppear { moved = true }
        .accessibilityHidden(true)
    }

    private func land(_ ctx: GraphicsContext, _ deck: Deck) {
        let far: CGFloat = 3000
        func fill(_ d: String, _ c: Color) { ctx.fill(Path(drawing: d), with: .color(c)) }
        if scene {
            fill("M-3000 104C-900 60 -500 70 -260 92C-60 110 20 62 130 88C240 114 330 62 420 84C510 106 700 52 900 78C1500 100 2400 80 3000 100V178H-3000Z", .white.opacity(0.07))
            fill("M-3000 128C-700 96 -300 118 -120 104C-20 96 90 122 240 118C340 115 420 104 560 108C760 114 900 92 3000 126V178H-3000Z", .white.opacity(0.08))
            ctx.fill(Path(CGRect(x: -far, y: 140, width: far * 2, height: 200)), with: .color(.water))
            ctx.stroke(Path(drawing: "M96 153h46M168 164h78M286 152h34M338 165h58M-150 158h70M-330 150h52M560 160h74M740 151h50"), with: .color(.white.opacity(0.32)), style: .init(lineWidth: 2.5, lineCap: .round))
        }
        let bank: Color = scene ? .bank : .brandAccent, rope = scene ? Color.white.opacity(0.62) : .brandAccent.opacity(0.55), foot = scene ? 260 : 158
        fill("M\(scene ? -3000 : 0) 109H42q12 0 14 12L\(scene ? 70 : 60) \(foot)H\(scene ? -3000 : 0)Z", bank)
        fill("M\(scene ? 3000 : 480) 109H438q-12 0-14 12L\(scene ? 410 : 420) \(foot)H\(scene ? 3000 : 480)Z", bank)
        ctx.stroke(deck.beam, with: .color(scene ? .white.opacity(0.34) : .brandAccent.opacity(0.6)), style: .init(lineWidth: 5, lineCap: .round))
        var ropes = Path(), posts = Path()
        for (i, j) in deck.joints.enumerated() {
            posts.move(to: CGPoint(x: j.x, y: j.y - 6)); posts.addLine(to: CGPoint(x: j.x, y: j.y - 36))
            guard i > 0 else { ropes.move(to: CGPoint(x: j.x, y: j.y - 33)); continue }
            let q = deck.joints[i - 1]
            ropes.addQuadCurve(to: CGPoint(x: j.x, y: j.y - 33), control: CGPoint(x: (q.x + j.x) / 2, y: (q.y + j.y) / 2 - 25))
        }
        ctx.stroke(ropes, with: .color(rope), lineWidth: 2)
        ctx.stroke(posts, with: .color(rope), style: .init(lineWidth: 4, lineCap: .round))
    }

    private func plank(_ p: Plank, _ part: Deck.Part, _ place: CGAffineTransform, _ u: CGFloat, word: String?) -> some View {
        let shape = part.outline.applying(place), edge = StrokeStyle(lineWidth: 2.5 * u, lineJoin: .round)
        return ZStack(alignment: .topLeading) {
            switch p {
            case .said:
                shape.fill(Color.amber); shape.stroke(Color.amberEdge, style: edge)
                if let word {
                    // Fits the word on its plank. The text beside the picture says it in full size.
                    Text(word).font(.custom("AtkinsonHyperlegibleNext-ExtraBold", fixedSize: min(19, (part.width - 12) / (CGFloat(max(1, word.count)) * 0.56)) * u)).foregroundStyle(Color.ink)
                        .fixedSize().position(part.at.applying(place))
                } else {
                    part.line.applying(place).stroke(.black.opacity(0.16), style: .init(lineWidth: 1.5 * u, dash: [26 * u, 9 * u]))
                }
            case .helped:
                Path { let c = part.at; $0.move(to: CGPoint(x: c.x - 15, y: c.y + 12)); $0.addLine(to: CGPoint(x: c.x, y: c.y + 34)); $0.addLine(to: CGPoint(x: c.x + 15, y: c.y + 12)) }
                    .applying(place).stroke(Color.brandAccent, style: .init(lineWidth: 4 * u, lineCap: .round, lineJoin: .round))
                shape.fill(Color.surface); shape.fill(Color.brandAccent.opacity(0.3)); shape.stroke(Color.brandAccent, style: edge)
            case .gap:
                if scene { shape.fill(.white.opacity(0.1)) }
                shape.stroke(scene ? Color.white : .muted, style: .init(lineWidth: 2.5 * u, lineJoin: .round, dash: [7 * u, 5 * u]))
            }
        }
    }
}

/// A saved word: the person's own photo, or its first letter on amber.
struct WordFace: View {
    let word: String, photo: Data?
    var body: some View {
        Color.chosen.aspectRatio(4 / 3, contentMode: .fit)
            .overlay {
                if let photo, let image = UIImage(data: photo) { Image(uiImage: image).resizable().scaledToFill() }
                else { Text(word.prefix(1).uppercased()).font(.largeTitle.weight(.bold)).foregroundStyle(Color.chosenFg) }
            }
            .clipShape(.rect(cornerRadius: 12))
            .accessibilityHidden(true)
    }
}

/// Saved words as cards.
struct Shelf: View {
    @Environment(AppModel.self) private var m
    @Environment(\.dynamicTypeSize) private var typeSize
    let words: [String], hint: String, tap: (String) -> Void
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: typeSize.isAccessibilitySize ? 160 : 100), spacing: 12)], spacing: 12) {
            ForEach(words, id: \.self) { w in
                Button { tap(w) } label: {
                    VStack(spacing: 8) { WordFace(word: w, photo: m.saved.practice[w]?.photo); Text(w).font(.headline).multilineTextAlignment(.center) }
                        .padding(8).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                        .background(Color.surface, in: .rect(cornerRadius: 18))
                        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.hair, lineWidth: 1.5))
                        .contentShape(.rect(cornerRadius: 18))
                }
                .buttonStyle(.plain).accessibilityHint(hint)
            }
        }
    }
}

/// Picks one picture and keeps a small copy on this device. iOS shows the picker, so the app never sees the rest of the library.
struct PhotoButton: View {
    @Environment(AppModel.self) private var m
    let word: String
    @State private var picked: PhotosPickerItem?
    @State private var failed = false
    var body: some View {
        PhotosPicker(selection: $picked, matching: .images) {
            Label(m.saved.practice[word]?.photo == nil ? "Add photo" : "Change photo", glyph: .camera).font(.body.weight(.semibold)).frame(minHeight: 44)
        }
        .accessibilityLabel("\(m.saved.practice[word]?.photo == nil ? "Add" : "Change") photo for \(word)")
        .onChange(of: picked) { _, item in
            guard let item else { return }
            picked = nil
            Task {
                if let data = try? await item.loadTransferable(type: Data.self), let small = smallPhoto(data) { m.setPhoto(word, small) } else { failed = true }
            }
        }
        .alert("Couldn't use that picture. Try another one.", isPresented: $failed) {}
    }
}

/// At most 480 pixels, the right way up, without the place or time it was taken.
func smallPhoto(_ data: Data) -> Data? {
    let options = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 480] as [CFString: Any]
    guard let source = CGImageSourceCreateWithData(data as CFData, nil), let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
    return UIImage(cgImage: image).jpegData(compressionQuality: 0.8)
}
