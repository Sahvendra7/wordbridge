import CoreText
import SwiftUI

/// The icons this app uses, from the set all three apps share (shared/icons.json, copied here by web/scripts/icons.mjs).
enum Glyph: String, CaseIterable {
    case add, alert, back, book, camera, check, chevron, close, cloud, cloudOff, device, done, emergency, expand, eye, hash, info, letters, lightbulb
    case message, mic, micOff, next, offline, pencil, practice, rotate, search, send, settings, share, shield, speaker, stop, talk, tap, target, undo
    case thing, person, mapPin, utensils, action, feeling, pill
    case card, copy, download, globe, pain, pictures, sentence
    // Named in shared/board.json and shared/tools.json.
    case ban, bathroom, calendar, car, clock, coffee, dizzy, drop, faceMild, faceSad, faceSevere, fileText, glasses, grid, hand, heart, helpCircle, home, hospital, menu, moon, pay
    case phone, price, receipt, smartphone, stethoscope, sun, thermometer, volumeOff, wind
    /// An icon named in a shared file.
    static func named(_ name: String) -> Glyph { Glyph(rawValue: name) ?? .info }

    /// `line` for buttons and text, `soft` for large pictures, `solid` for what is chosen or urgent.
    enum Weight { case line, soft, solid }

    /// Soft layer, line, solid, each in a 256 box.
    fileprivate var layers: [Path] { Self.drawn[self] ?? [] }
    private static let drawn: [Glyph: [Path]] = {
        let file = Bundle.main.url(forResource: "icons", withExtension: "json").flatMap { try? Data(contentsOf: $0) }
        let all = file.flatMap { try? JSONDecoder().decode([String: [String]].self, from: $0) } ?? [:]
        let mine = Dictionary(uniqueKeysWithValues: allCases.compactMap { g in all[g.rawValue].map { (g, $0.map(Path.init(drawing:))) } })
        assert(mine.count == allCases.count, "icons.json has no drawing for \(allCases.filter { mine[$0] == nil })")
        return mine
    }()
}

extension Path {
    /// Reads the commands web/scripts/icons.mjs writes: M m L l H h V v C c Q q Z z.
    init(drawing: String) {
        self.init()
        let scan = Scanner(string: drawing)
        scan.charactersToBeSkipped = CharacterSet(charactersIn: " ,")
        var at = CGPoint.zero, start = CGPoint.zero, command: Character = "M"
        while !scan.isAtEnd {
            if let letter = scan.scanCharacters(from: .letters) { command = letter.last! }
            let relative = command.isLowercase
            let base = relative ? at : .zero
            func number() -> CGFloat { CGFloat(scan.scanDouble() ?? 0) }
            func point() -> CGPoint { let x = number(); return CGPoint(x: base.x + x, y: base.y + number()) }
            switch command.uppercased() {
            // Further pairs after a move are lines.
            case "M": at = point(); start = at; move(to: at); command = relative ? "l" : "L"
            case "L": at = point(); addLine(to: at)
            case "H": at.x = base.x + number(); addLine(to: at)
            case "V": at.y = base.y + number(); addLine(to: at)
            case "C": let a = point(), b = point(); at = point(); addCurve(to: at, control1: a, control2: b)
            case "Q": let a = point(); at = point(); addQuadCurve(to: at, control: a)
            case "Z": closeSubpath(); at = start
            default: return
            }
        }
    }
}

private struct Drawing: Shape {
    let drawing: Path
    func path(in r: CGRect) -> Path { drawing.applying(CGAffineTransform(translationX: r.minX, y: r.minY).scaledBy(x: r.width / 256, y: r.height / 256)) }
}

/// Decoration beside a name, so it is always hidden from VoiceOver. Grows with the text size.
struct GlyphIcon: View {
    let glyph: Glyph, weight: Glyph.Weight, size: CGFloat
    @ScaledMetric(relativeTo: .body) private var scale: CGFloat = 1
    init(_ glyph: Glyph, _ weight: Glyph.Weight = .line, size: CGFloat = 24) { self.glyph = glyph; self.weight = weight; self.size = size }
    var body: some View {
        let layers = glyph.layers, side = size * min(scale, 1.8)
        ZStack {
            if layers.count == 3 {
                if weight == .soft { Drawing(drawing: layers[0]).opacity(0.2) }
                Drawing(drawing: layers[weight == .solid ? 2 : 1])
            }
        }
        .frame(width: side, height: side).accessibilityHidden(true)
    }
}

extension Label where Title == Text, Icon == GlyphIcon {
    init(_ title: String, glyph: Glyph, _ weight: Glyph.Weight = .line, size: CGFloat = 24) { self.init { Text(title) } icon: { GlyphIcon(glyph, weight, size: size) } }
}

/// Atkinson Hyperlegible Next, made by the Braille Institute so that letters are hard to mix up. The web and Android apps use it too.
/// These stand in for the system styles of the same name and still follow the person's text size.
extension Font {
    static func registerAtkinson() {
        CTFontManagerRegisterFontURLs((Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? []) as CFArray, .process, true, nil)
    }
    static func atkinson(_ size: CGFloat, _ style: TextStyle = .body, _ face: String = "Regular") -> Font { .custom("AtkinsonHyperlegibleNext-\(face)", size: size, relativeTo: style) }
    static var largeTitle: Font { atkinson(33, .largeTitle) }
    static var title: Font { atkinson(28, .title) }
    static var title2: Font { atkinson(23, .title2) }
    static var title3: Font { atkinson(20, .title3) }
    static var headline: Font { atkinson(18, .headline, "Bold") }
    static var body: Font { atkinson(18, .body) }
    static var subheadline: Font { atkinson(16, .subheadline) }
    static var footnote: Font { atkinson(14, .footnote) }
}
