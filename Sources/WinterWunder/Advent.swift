import AppKit
import Combine
import SwiftUI

// MARK: - Model

/// One door of the advent calendar. The content comes from `i18n/strings.json` (`wwAdvent`).
struct AdventDoor: Identifiable {
    let day: Int
    /// "effect", "sticker", "joke" or "finale".
    let kind: String
    /// Effect name for effects, the emoji for stickers and the finale.
    let value: String
    let texts: [String]

    var id: Int { day }
    var text: String { texts[min(L10n.index, texts.count - 1)] }

    /// Sticker unlocked by this door, if any.
    var sticker: String? { kind == "sticker" || kind == "finale" ? value : nil }

    /// What is shown behind the opened door.
    var icon: String {
        switch kind {
        case "sticker", "finale": return value
        case "joke": return "😄"
        default: return AdventEffects.icons[value] ?? "🎁"
        }
    }
}

/// Opened doors (per year), unlocked stickers and the daily reminder.
@MainActor
final class AdventStore: ObservableObject {
    static let shared = AdventStore()

    /// Door positions in the 6 x 4 grid, mixed up like a real advent calendar.
    static let layout = [7, 15, 1, 22, 10, 18, 3, 13, 20, 5, 24, 9, 16, 2, 11, 19, 6, 14, 23, 8, 17, 4, 21, 12]

    let doors: [AdventDoor] = wwAdvent.enumerated().map { i, d in
        AdventDoor(day: i + 1, kind: d.kind, value: d.value, texts: d.texts)
    }
    @Published private(set) var opened: Set<Int>

    private let defaults = UserDefaults.standard

    private init() {
        opened = Set(UserDefaults.standard.array(forKey: Self.storageKey) as? [Int] ?? [])
    }

    /// `-WWAdventDay <n>` simulates a December day for testing; its state is kept apart from the real one.
    private static var debugDay: Int? {
        UserDefaults.standard.object(forKey: "WWAdventDay") == nil ? nil : UserDefaults.standard.integer(forKey: "WWAdventDay")
    }

    static var year: Int { Calendar.current.component(.year, from: Date()) }

    private static var storageKey: String { debugDay == nil ? "advent.\(year)" : "advent.debug" }

    /// Day of December today (1...31), or nil outside December.
    var today: Int? {
        if let d = Self.debugDay { return d }
        let c = Calendar.current.dateComponents([.month, .day], from: Date())
        return c.month == 12 ? c.day : nil
    }

    func canOpen(_ day: Int) -> Bool { (today ?? 0) >= day }

    /// Today's door while it is still closed.
    var pending: Int? {
        guard let t = today, t <= 24, !opened.contains(t) else { return nil }
        return t
    }

    var unlockedStickers: [String] {
        doors.filter { opened.contains($0.day) }.compactMap(\.sticker)
    }

    var status: String {
        guard let t = today else { return L("advent.before") }
        if let p = pending { return L("advent.today", p) }
        if opened.count >= 24 { return L("advent.allOpen") }
        if t < 24 { return L("advent.tomorrow", t + 1) }
        return L("advent.missed")
    }

    func open(_ door: AdventDoor) {
        guard canOpen(door.day) else { return }
        if !opened.contains(door.day) {
            opened.insert(door.day)
            defaults.set(opened.sorted(), forKey: Self.storageKey)
            if let s = door.sticker { AppState.shared.sticker = s }
        }
        AdventEffects.play(door)
    }

    /// Shows a bubble once per day while today's door is still closed.
    func remindIfNeeded() {
        guard let p = pending else { return }
        let stamp = "\(Self.storageKey)-\(p)"
        let key = Self.debugDay == nil ? "adventReminded" : "adventReminded.debug"
        guard defaults.string(forKey: key) != stamp else { return }
        defaults.set(stamp, forKey: key)
        let s = NSScreen.main?.frame ?? .zero
        DecorationStore.shared.say(L("advent.reminder.mac", p), at: CGPoint(x: s.midX, y: s.midY + 40), ttl: 9)
    }
}

// MARK: - Effects

/// Surprises behind the doors. Timed effects are read by the overlay scenes.
@MainActor
enum AdventEffects {
    nonisolated static let icons = ["goldSnow": "✨", "cookieRain": "🍪", "santa": "🎅", "discoLights": "🪩",
                        "shootingStars": "🌠", "plow": "🚜", "giantFlakes": "❄️", "confetti": "🎉"]
    static let gold = NSColor(red: 1, green: 0.8, blue: 0.25, alpha: 1)

    static var goldUntil: TimeInterval = 0
    static var giantUntil: TimeInterval = 0
    static var discoUntil: TimeInterval = 0
    static var starsUntil: TimeInterval = 0
    static var rainUntil: TimeInterval = 0
    static var rainEmojis: [String] = []

    private static var now: TimeInterval { CACurrentMediaTime() }
    private static var world: SnowWorld { SnowWorld.shared }

    static func play(_ door: AdventDoor) {
        switch door.kind {
        case "sticker":
            DecorationStore.shared.burst(Burst(pos: world.mouse, kind: .sparkle, count: 20))
        case "finale":
            SantaController.shared.callNow()
            confetti()
            goldUntil = now + 60
            rain(["🎁", "⭐️", "🍪", "🎄"], seconds: 30)
        case "effect":
            switch door.value {
            case "goldSnow": goldUntil = now + 60
            case "cookieRain": rain(["🍪"], seconds: 40)
            case "santa": SantaController.shared.callNow()
            case "discoLights":
                giftLights()
                discoUntil = now + 60
            case "shootingStars": starsUntil = now + 15
            case "plow": PlowController.shared.callNow()
            case "giantFlakes": giantUntil = now + 60
            case "confetti": confetti()
            default: break
            }
        default:
            break
        }
    }

    private static func rain(_ emojis: [String], seconds: TimeInterval) {
        rainEmojis = emojis
        rainUntil = now + seconds
    }

    private static func confetti() {
        guard let s = world.screenFrame(containing: world.mouse) ?? NSScreen.main?.frame else { return }
        for k in 0..<14 {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(k) * 0.22) {
                let p = CGPoint(x: .rnd(s.minX + 80, s.maxX - 80), y: .rnd(s.minY + s.height * 0.35, s.maxY - 80))
                DecorationStore.shared.burst(Burst(pos: p, kind: .confetti, count: 60))
            }
        }
    }

    /// Garlands of lights along the top of the current screen, just below the menu bar.
    private static func giftLights() {
        guard let screen = NSScreen.screens.first(where: { $0.frame.contains(world.mouse) }) ?? NSScreen.main else { return }
        let f = screen.frame
        let top = screen.visibleFrame.maxY - 4
        let width = f.width - 60
        let count = max(2, Int((width / 420).rounded()))
        let step = width / CGFloat(count)
        for i in 0..<count {
            let a = CGPoint(x: f.minX + 30 + CGFloat(i) * step, y: top)
            let b = CGPoint(x: a.x + step, y: top)
            DecorationStore.shared.addLights(from: Anchor(windowID: nil, offset: a), a, to: Anchor(windowID: nil, offset: b), b)
        }
    }
}

// MARK: - Window

@MainActor
final class AdventWindow {
    static let shared = AdventWindow()
    private var window: NSWindow?

    func show() {
        if window == nil {
            let w = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 580, height: 560),
                             styleMask: [.titled, .closable, .fullSizeContentView], backing: .buffered, defer: false)
            w.titlebarAppearsTransparent = true
            w.titleVisibility = .hidden
            w.isReleasedWhenClosed = false
            w.level = .floating
            w.appearance = NSAppearance(named: .darkAqua)
            let host = NSHostingView(rootView: AdventCalendarView())
            w.contentView = host
            w.setContentSize(host.fittingSize)
            window = w
        }
        window?.title = L("advent.title")
        window?.center()
        NSApp.activate(ignoringOtherApps: true)
        window?.makeKeyAndOrderFront(nil)
    }
}

// MARK: - Views

struct AdventCalendarView: View {
    @ObservedObject var store = AdventStore.shared
    @ObservedObject var settings = AppSettings.shared
    @State private var selected: Int?
    @State private var note: String?
    @State private var wiggle: Int?
    @State private var pulse = false

    private let gold = Color(red: 1, green: 0.82, blue: 0.35)
    private let columns = Array(repeating: GridItem(.fixed(80), spacing: 10), count: 6)

    var body: some View {
        VStack(spacing: 16) {
            VStack(spacing: 4) {
                Text(verbatim: "🎄 \(L("advent.title")) \(AdventStore.year)")
                    .font(.system(size: 22, weight: .bold, design: .rounded))
                Text(store.status)
                    .font(.system(size: 13))
                    .foregroundStyle(.white.opacity(0.75))
            }
            LazyVGrid(columns: columns, spacing: 10) {
                ForEach(AdventStore.layout, id: \.self) { day in
                    let door = store.doors[day - 1]
                    AdventDoorView(door: door, isOpen: store.opened.contains(day), available: store.canOpen(day),
                                   isToday: store.today == day, pulse: pulse)
                        .modifier(Shake(amount: wiggle == day ? 1 : 0))
                        .onTapGesture { tap(door) }
                }
            }
            message
        }
        .foregroundStyle(.white)
        .padding(EdgeInsets(top: 34, leading: 20, bottom: 20, trailing: 20))
        .frame(width: 580)
        .background(AdventBackground())
        .onAppear {
            withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) { pulse = true }
        }
    }

    private var message: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let day = selected {
                Text(L("advent.door", day))
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(gold)
                Text(store.doors[day - 1].text)
                    .font(.system(size: 15, weight: .medium))
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                Text(note ?? L("advent.hint"))
                    .font(.system(size: 14))
                    .foregroundStyle(.white.opacity(0.85))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.08)))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.white.opacity(0.14)))
    }

    private func tap(_ door: AdventDoor) {
        note = nil
        if store.opened.contains(door.day) {
            selected = door.day
            AdventEffects.play(door)
        } else if store.canOpen(door.day) {
            withAnimation(.spring(response: 0.7, dampingFraction: 0.65)) { store.open(door) }
            selected = door.day
        } else {
            selected = nil
            note = L("advent.locked", door.day, door.day)
            wiggle = nil
            DispatchQueue.main.async {
                withAnimation(.linear(duration: 0.45)) { wiggle = door.day }
            }
        }
    }
}

private struct AdventDoorView: View {
    let door: AdventDoor
    let isOpen: Bool
    let available: Bool
    let isToday: Bool
    let pulse: Bool

    private static let palette: [(Color, Color)] = [
        (Color(red: 0.78, green: 0.12, blue: 0.16), Color(red: 0.52, green: 0.04, blue: 0.08)),
        (Color(red: 0.12, green: 0.5, blue: 0.29), Color(red: 0.04, green: 0.31, blue: 0.17)),
        (Color(red: 0.88, green: 0.64, blue: 0.18), Color(red: 0.64, green: 0.41, blue: 0.06)),
        (Color(red: 0.18, green: 0.33, blue: 0.66), Color(red: 0.09, green: 0.18, blue: 0.44)),
    ]
    private let gold = Color(red: 1, green: 0.82, blue: 0.35)

    var body: some View {
        let colors = Self.palette[(door.day * 7) % Self.palette.count]
        let highlight = isToday && !isOpen
        ZStack {
            // Inside: paper with the surprise.
            RoundedRectangle(cornerRadius: 10)
                .fill(Color(red: 0.98, green: 0.94, blue: 0.84))
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.black.opacity(0.25), lineWidth: 1))
            Text(door.icon).font(.system(size: 34))

            // Front: the door, which swings open on its left hinge.
            RoundedRectangle(cornerRadius: 10)
                .fill(LinearGradient(colors: [colors.0, colors.1], startPoint: .top, endPoint: .bottom))
                .overlay(alignment: .topLeading) {
                    Text("✦").font(.system(size: 11)).opacity(0.35).padding(6)
                }
                .overlay {
                    Text("\(door.day)")
                        .font(.system(size: 30, weight: .heavy, design: .rounded))
                        .shadow(color: .black.opacity(0.4), radius: 2, y: 1)
                }
                .overlay(alignment: .bottomTrailing) {
                    if !available { Text("🔒").font(.system(size: 11)).padding(5) }
                }
                .overlay(RoundedRectangle(cornerRadius: 10)
                    .strokeBorder(Color.white.opacity(0.3), style: StrokeStyle(lineWidth: 1.5, dash: [4, 3])))
                .brightness(available || isOpen ? 0 : -0.15)
                .rotation3DEffect(.degrees(isOpen ? -74 : 0), axis: (x: 0, y: 1, z: 0), anchor: .leading, perspective: 0.22)
                .shadow(color: .black.opacity(isOpen ? 0.45 : 0), radius: 4, x: 3)
        }
        .frame(width: 80, height: 80)
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(gold, lineWidth: 3).padding(-3).opacity(highlight ? (pulse ? 1 : 0.35) : 0))
        .shadow(color: gold.opacity(highlight ? 0.8 : 0), radius: pulse ? 12 : 4)
        .contentShape(Rectangle())
    }
}

private struct Shake: GeometryEffect {
    var amount: CGFloat
    var animatableData: CGFloat {
        get { amount }
        set { amount = newValue }
    }

    func effectValue(size: CGSize) -> ProjectionTransform {
        ProjectionTransform(CGAffineTransform(translationX: 7 * sin(amount * .pi * 6), y: 0))
    }
}

private struct AdventBackground: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 0.4, green: 0.05, blue: 0.09), Color(red: 0.05, green: 0.2, blue: 0.13)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
            Canvas { ctx, size in
                // Fixed pseudo-random snow dots.
                var seed: UInt64 = 7
                func next() -> CGFloat {
                    seed = seed &* 6364136223846793005 &+ 1442695040888963407
                    return CGFloat(seed >> 33) / CGFloat(UInt64(1) << 31)
                }
                for _ in 0..<80 {
                    let r = 1 + next() * 2.5
                    let rect = CGRect(x: next() * size.width, y: next() * size.height, width: r, height: r)
                    ctx.fill(Path(ellipseIn: rect), with: .color(.white.opacity(0.08 + next() * 0.18)))
                }
            }
        }
    }
}
