import AppKit

// MARK: - File format

/// A window that decorations hang on, as it looked when they were last saved.
struct SavedWindow: Codable, Equatable {
    /// Window number at save time. Still valid after a restart of WinterWunder while the window stays open.
    var id: UInt32
    /// Bundle identifier of the owning app (or its name when it has none).
    var app: String
    var x: Double
    var y: Double
    var width: Double
    var height: Double
    /// Last time the window was seen; decorations of windows not found again for a while are dropped.
    var seen: Date

    var frame: CGRect { CGRect(x: x, y: y, width: width, height: height) }
}

struct SavedAnchor: Codable, Equatable {
    /// Index into `SavedDecorations.windows`, or nil for a fixed point on the desktop.
    var window: Int?
    var x: Double
    var y: Double
    var fromRight: Bool?
}

struct SavedOrnament: Codable, Equatable {
    /// bauble, sticker, hat or snowman.
    var kind: String
    var color: Int?
    var emoji: String?
    var tilt: Double?
    var anchor: SavedAnchor
}

struct SavedLight: Codable, Equatable {
    var a: SavedAnchor
    var b: SavedAnchor
    var length: Double
    var seed: Int
}

struct SavedDecorations: Codable, Equatable {
    var version = 1
    var windows: [SavedWindow] = []
    var ornaments: [SavedOrnament] = []
    var lights: [SavedLight] = []

    var isEmpty: Bool { ornaments.isEmpty && lights.isEmpty }
}

// MARK: - Finding windows again

/// A window that is open now, as seen by the matcher.
struct CandidateWindow {
    var id: CGWindowID
    var app: String
    var frame: CGRect
}

enum WindowMatcher {
    /// How different a window may be (pixels of size difference plus a quarter of the move) and still count as the same.
    static let maxScore: CGFloat = 300

    static func score(_ saved: SavedWindow, _ c: CandidateWindow) -> CGFloat {
        let f = saved.frame
        return abs(f.width - c.frame.width) + abs(f.height - c.frame.height)
            + 0.25 * (abs(f.minX - c.frame.minX) + abs(f.minY - c.frame.minY))
    }

    /// Pairs saved windows (by index) with open windows of the same app, best fits first.
    /// A pair is accepted when the frames are close, or when the app has exactly one open window.
    static func match(_ saved: [Int: SavedWindow], among candidates: [CandidateWindow]) -> [Int: CGWindowID] {
        var pairs: [(index: Int, cand: CandidateWindow, score: CGFloat)] = []
        var perApp: [String: Int] = [:]
        for c in candidates { perApp[c.app, default: 0] += 1 }
        for (i, s) in saved {
            for c in candidates where c.app == s.app {
                pairs.append((i, c, score(s, c)))
            }
        }
        pairs.sort { $0.score != $1.score ? $0.score < $1.score : $0.index < $1.index }
        var out: [Int: CGWindowID] = [:]
        var taken = Set<CGWindowID>()
        for p in pairs where out[p.index] == nil && !taken.contains(p.cand.id) {
            guard p.score <= maxScore || perApp[p.cand.app] == 1 else { continue }
            out[p.index] = p.cand.id
            taken.insert(p.cand.id)
        }
        return out
    }
}

// MARK: - Store

/// Saves placed decorations and light strings to disk and puts them back after a restart.
///
/// Decorations on the desktop come back where they were. Decorations on a window come back on the same
/// window when it is still open (window numbers survive a restart of WinterWunder). After a reboot or when
/// the app was quit, they go to the window of the same app whose size and position fit best, as soon as
/// one appears. Until then they wait, for up to two weeks.
@MainActor
final class DecorationPersistence {
    static let shared = DecorationPersistence()

    static let pendingLifetime: TimeInterval = 14 * 24 * 3600
    private static let saveInterval: CGFloat = 5
    private static let matchInterval: CGFloat = 2

    private let url: URL?
    private var loaded = false
    private var lastWritten: Data?
    private var sinceSave: CGFloat = 0
    private var sinceMatch: CGFloat = 0
    private var bundleIDs: [Int: String] = [:]

    /// Decorations read from disk whose window has not been found yet, in file form.
    private var pending = SavedDecorations()
    /// Saved window index -> window found for it.
    private var found: [Int: CGWindowID] = [:]

    private var world: SnowWorld { SnowWorld.shared }
    private var store: DecorationStore { DecorationStore.shared }

    private init() {
        let d = UserDefaults.standard
        if d.bool(forKey: "WWDemo") {
            // Demo runs neither read nor overwrite the real decorations.
            url = nil
        } else if let path = d.string(forKey: "WWDecorationsFile") {
            url = URL(fileURLWithPath: (path as NSString).expandingTildeInPath)
        } else {
            let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            url = base?.appendingPathComponent("WinterWunder", isDirectory: true).appendingPathComponent("decorations.json")
        }
    }

    /// Called every frame from `DecorationStore.tick`, after the window list was refreshed.
    func tick(dt: CGFloat) {
        guard url != nil else { return }
        if !loaded {
            loaded = true
            load()
        }
        sinceMatch += dt
        if !pending.isEmpty && sinceMatch >= Self.matchInterval {
            sinceMatch = 0
            restorePending()
        }
        sinceSave += dt
        if sinceSave >= Self.saveInterval {
            sinceSave = 0
            save()
        }
    }

    /// Forgets everything, including decorations still waiting for their window.
    func clear() {
        pending = SavedDecorations()
        found = [:]
        save()
    }

    // MARK: Loading

    private func load() {
        guard let url, let data = try? Data(contentsOf: url) else { return }
        guard let file = try? JSONDecoder().decode(SavedDecorations.self, from: data) else {
            NSLog("WinterWunder: could not read \(url.path)")
            return
        }
        lastWritten = data
        pending = file
        found = [:]
        // Windows still open since the last save keep their number (WinterWunder restarted, e.g. after an update).
        for (i, w) in file.windows.enumerated() {
            guard let now = world.tracker.describe(CGWindowID(w.id)), appID(now) == w.app else { continue }
            found[i] = now.id
            if world.window(now.id) == nil { world.adoptHidden(now.id) }
        }
        restorePending()
    }

    /// Matches waiting windows against open ones and adds every decoration whose anchors can all be resolved.
    private func restorePending() {
        let now = Date()
        let open = Set(pending.windows.indices).subtracting(found.keys)
        var waiting: [Int: SavedWindow] = [:]
        for i in open where now.timeIntervalSince(pending.windows[i].seen) < Self.pendingLifetime {
            waiting[i] = pending.windows[i]
        }
        if !waiting.isEmpty {
            let busy = Set(found.values).union(decoratedWindows())
            let candidates = world.windows.filter { !busy.contains($0.id) }
                .map { CandidateWindow(id: $0.id, app: appID($0), frame: $0.frame) }
            for (i, id) in WindowMatcher.match(waiting, among: candidates) { found[i] = id }
        }

        let screens = NSScreen.screens.map { $0.frame.insetBy(dx: -40, dy: -40) }
        var ornaments: [Ornament] = []
        var lights: [LightString] = []
        var keptOrnaments: [SavedOrnament] = []
        var keptLights: [SavedLight] = []

        for s in pending.ornaments {
            switch anchor(s.anchor, screens: screens, now: now) {
            case .ready(let a):
                if let o = ornament(s, anchor: a) { ornaments.append(o) }
            case .wait:
                keptOrnaments.append(s)
            case .drop:
                break
            }
        }
        for s in pending.lights {
            switch (anchor(s.a, screens: screens, now: now), anchor(s.b, screens: screens, now: now)) {
            case (.ready(let a), .ready(let b)):
                let pa = point(a), pb = point(b)
                lights.append(LightString(a: a, b: b, pa: pa, pb: pb, restLength: CGFloat(s.length), seed: s.seed))
            case (.drop, _), (_, .drop):
                break
            default:
                keptLights.append(s)
            }
        }
        pending.ornaments = keptOrnaments
        pending.lights = keptLights
        if pending.isEmpty {
            pending = SavedDecorations()
            found = [:]
        }
        if !ornaments.isEmpty || !lights.isEmpty {
            store.restore(ornaments, lights: lights)
        }
    }

    private enum AnchorResult {
        case ready(Anchor)
        case wait
        case drop
    }

    private func anchor(_ s: SavedAnchor, screens: [CGRect], now: Date) -> AnchorResult {
        let offset = CGPoint(x: s.x, y: s.y)
        guard let i = s.window else {
            // Desktop points only come back when that spot is still on a screen.
            return screens.contains { $0.contains(offset) } ? .ready(Anchor(windowID: nil, offset: offset)) : .drop
        }
        guard pending.windows.indices.contains(i) else { return .drop }
        if let id = found[i] { return .ready(Anchor(windowID: id, offset: offset, fromRight: s.fromRight ?? false)) }
        return now.timeIntervalSince(pending.windows[i].seen) < Self.pendingLifetime ? .wait : .drop
    }

    private func point(_ a: Anchor) -> CGPoint {
        if case .point(let p) = store.resolve(a) { return p }
        return a.offset
    }

    private func ornament(_ s: SavedOrnament, anchor: Anchor) -> Ornament? {
        let kind: OrnamentKind
        switch s.kind {
        case "bauble": kind = .bauble(s.color ?? 0)
        case "sticker": kind = .sticker(s.emoji ?? "⭐️")
        case "hat": kind = .hat
        case "snowman": kind = .snowman
        default: return nil
        }
        let o = Ornament(kind: kind, anchor: anchor, pos: point(anchor))
        o.tilt = CGFloat(s.tilt ?? 0)
        return o
    }

    // MARK: Saving

    func save() {
        guard let url, loaded else { return }
        let file = snapshot()
        guard let data = try? JSONEncoder().encode(file), data != lastWritten else { return }
        do {
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: url, options: .atomic)
            lastWritten = data
        } catch {
            NSLog("WinterWunder: could not save decorations: \(error)")
        }
    }

    /// Current decorations plus the ones still waiting for their window.
    private func snapshot() -> SavedDecorations {
        var out = SavedDecorations()
        var windowIndex: [CGWindowID: Int] = [:]
        let now = Date()

        func saved(_ a: Anchor) -> SavedAnchor? {
            guard let id = a.windowID else { return SavedAnchor(window: nil, x: a.offset.x, y: a.offset.y) }
            if windowIndex[id] == nil {
                guard let w = world.window(id) ?? world.tracker.describe(id) else { return nil }
                windowIndex[id] = out.windows.count
                out.windows.append(SavedWindow(id: id, app: appID(w), x: w.frame.minX, y: w.frame.minY,
                                               width: w.frame.width, height: w.frame.height, seen: now))
            }
            return SavedAnchor(window: windowIndex[id], x: a.offset.x, y: a.offset.y, fromRight: a.fromRight ? true : nil)
        }

        for o in store.ornaments where !o.dead && o.autoHat == nil {
            guard let a = o.anchor, let sa = saved(a) else { continue }
            var s = SavedOrnament(kind: "", anchor: sa)
            switch o.kind {
            case .bauble(let c): s.kind = "bauble"; s.color = c
            case .sticker(let e): s.kind = "sticker"; s.emoji = e
            case .hat: s.kind = "hat"; s.tilt = Double(o.tilt)
            case .snowman: s.kind = "snowman"
            default: continue
            }
            out.ornaments.append(s)
        }
        for l in store.lights where !l.dead {
            guard let a = saved(l.a), let b = saved(l.b) else { continue }
            out.lights.append(SavedLight(a: a, b: b, length: Double(l.restLength), seed: l.seed))
        }

        // Decorations still waiting keep their windows as they were last seen.
        if !pending.isEmpty {
            var remap: [Int: Int] = [:]
            func moved(_ a: SavedAnchor) -> SavedAnchor {
                guard let i = a.window else { return a }
                if remap[i] == nil {
                    remap[i] = out.windows.count
                    out.windows.append(pending.windows[i])
                }
                var m = a
                m.window = remap[i]
                return m
            }
            for s in pending.ornaments {
                var m = s
                m.anchor = moved(s.anchor)
                out.ornaments.append(m)
            }
            for s in pending.lights {
                var m = s
                m.a = moved(s.a)
                m.b = moved(s.b)
                out.lights.append(m)
            }
        }
        return out
    }

    // MARK: Helpers

    /// Windows that already carry a placed decoration (not counting automatic hats).
    private func decoratedWindows() -> Set<CGWindowID> {
        var ids = Set<CGWindowID>()
        for o in store.ornaments where o.autoHat == nil { if let id = o.anchor?.windowID { ids.insert(id) } }
        for l in store.lights {
            if let id = l.a.windowID { ids.insert(id) }
            if let id = l.b.windowID { ids.insert(id) }
        }
        return ids
    }

    private func appID(_ w: TrackedWindow) -> String {
        if let id = bundleIDs[w.pid] { return id }
        let id = NSRunningApplication(processIdentifier: pid_t(w.pid))?.bundleIdentifier ?? w.owner
        bundleIDs[w.pid] = id
        return id
    }
}
