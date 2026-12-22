import AppKit
import QuartzCore

/// A visible application window in global Cocoa coordinates (origin bottom-left of the primary screen).
struct TrackedWindow {
    let id: CGWindowID
    var frame: CGRect
    /// Owning process and its name (no permission needed), used to find a window again after a restart.
    var pid: Int = 0
    var owner: String = ""
}

enum WindowState {
    case visible(CGRect)
    case hidden
    case gone
}

/// A snow particle that is thrown or falls off something (shovel, shake, edge spill).
struct Clump {
    var pos: CGPoint
    var vel: CGVector
    var size: CGFloat
}

/// Reads window geometry from the window server. Only bounds are used, which needs no permission.
@MainActor
final class WindowTracker {
    private let ownPID = Int(ProcessInfo.processInfo.processIdentifier)

    /// The window server's own windows below normal windows, in global Cocoa coordinates, as of the last
    /// `onScreenWindows()`. They include a flat strip behind the menu bar of every screen that shows a
    /// normal desktop; a screen showing a native full-screen Space has no such strip.
    private(set) var backdrops: [CGRect] = []

    func onScreenWindows() -> [TrackedWindow] {
        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] else {
            backdrops = []
            return []
        }
        let primaryH = NSScreen.screens.first?.frame.height ?? 0
        var out: [TrackedWindow] = []
        out.reserveCapacity(list.count)
        backdrops.removeAll(keepingCapacity: true)
        for info in list {
            guard let layer = info[kCGWindowLayer as String] as? Int else { continue }
            if layer < 0, info[kCGWindowOwnerName as String] as? String == "Window Server",
               let bd = info[kCGWindowBounds as String] as? NSDictionary,
               let b = CGRect(dictionaryRepresentation: bd) {
                backdrops.append(CGRect(x: b.minX, y: primaryH - b.maxY, width: b.width, height: b.height))
            }
            guard layer == 0,
                  let pid = info[kCGWindowOwnerPID as String] as? Int, pid != ownPID,
                  let num = info[kCGWindowNumber as String] as? Int,
                  let bd = info[kCGWindowBounds as String] as? NSDictionary,
                  let b = CGRect(dictionaryRepresentation: bd) else { continue }
            if let alpha = info[kCGWindowAlpha as String] as? Double, alpha < 0.1 { continue }
            if b.width < 80 || b.height < 40 { continue }
            out.append(TrackedWindow(id: CGWindowID(num),
                                     frame: CGRect(x: b.minX, y: primaryH - b.maxY, width: b.width, height: b.height),
                                     pid: pid, owner: info[kCGWindowOwnerName as String] as? String ?? ""))
        }
        return out
    }

    /// Radius of the rounded top corners of normal windows. The window server does not report it;
    /// macOS 26 (Tahoe) rounds windows clearly more than earlier versions.
    static let cornerRadius: CGFloat = {
        if #available(macOS 26, *) { return 16 }
        return 10
    }()

    func exists(_ id: CGWindowID) -> Bool {
        guard let list = CGWindowListCopyWindowInfo([.optionIncludingWindow], id) as? [[String: Any]] else { return false }
        return !list.isEmpty
    }

    /// Owner and frame of one window, also when it is not on screen (other Space, minimized).
    func describe(_ id: CGWindowID) -> TrackedWindow? {
        guard let list = CGWindowListCopyWindowInfo([.optionIncludingWindow], id) as? [[String: Any]],
              let info = list.first(where: { ($0[kCGWindowNumber as String] as? Int) == Int(id) }),
              let pid = info[kCGWindowOwnerPID as String] as? Int,
              let bd = info[kCGWindowBounds as String] as? NSDictionary,
              let b = CGRect(dictionaryRepresentation: bd) else { return nil }
        let primaryH = NSScreen.screens.first?.frame.height ?? 0
        return TrackedWindow(id: id, frame: CGRect(x: b.minX, y: primaryH - b.maxY, width: b.width, height: b.height),
                             pid: pid, owner: info[kCGWindowOwnerName as String] as? String ?? "")
    }
}

/// A height map of snow lying on a window's top edge or on the bottom of a screen.
@MainActor
final class Surface {
    static let colW: CGFloat = 3

    let key: Int
    let isGround: Bool
    var frame: CGRect
    var heights: [CGFloat]
    /// Visible x ranges relative to `frame.minX` (parts of the top edge not covered by other windows).
    var spans: [ClosedRange<CGFloat>]
    var visible = true
    var active = false
    var version = 0
    var spanVersion = 0
    var lastSeen: TimeInterval = 0
    var smoothVel = CGVector.zero
    var lastSign = 0
    var reversals: [TimeInterval] = []
    var spillLeft: CGFloat = 0
    var spillRight: CGFloat = 0
    var lastRelaxBump: TimeInterval = 0
    /// Radius of the window's rounded top corners (0 for the ground).
    var corner: CGFloat = 0
    /// The window's top edge reaches the top of a screen (full screen, maximized, or just moved up
    /// to the menu bar). Snow on it would cover the menu bar, so only a thin layer may lie there.
    var touchesTop = false
    /// The window is at the top of a screen in native full screen, where no snow may lie at all.
    var inFullScreen = false

    /// Snow depth on a window touching the top of a screen; thin enough to leave menu bar text readable.
    static let topEdgePile: CGFloat = 3

    var baseY: CGFloat { frame.maxY }

    /// How far the window's top edge falls below `baseY` at `rel` (x relative to `frame.minX`)
    /// because of the rounded corners, so snow follows the curve instead of floating above it.
    func edgeDrop(atRel rel: CGFloat) -> CGFloat {
        let r = min(corner, frame.width / 2)
        guard r > 0 else { return 0 }
        let d = rel < r ? r - rel : (rel > frame.width - r ? rel - (frame.width - r) : 0)
        guard d > 0 else { return 0 }
        return r - sqrt(max(0, r * r - min(d, r) * min(d, r)))
    }

    /// Height of the window's top edge at column `i`, relative to `baseY` (zero or negative).
    func edgeY(column i: Int) -> CGFloat {
        -edgeDrop(atRel: (CGFloat(i) + 0.5) * Surface.colW)
    }

    init(key: Int, isGround: Bool, frame: CGRect) {
        self.key = key
        self.isGround = isGround
        self.frame = frame
        heights = Array(repeating: 0, count: max(1, Int(ceil(frame.width / Surface.colW))))
        spans = [0...frame.width]
    }

    func spanContains(_ rel: CGFloat) -> Bool {
        if isGround { return true }
        for s in spans where s.contains(rel) { return true }
        return false
    }

    func isGround(of screen: CGRect) -> Bool {
        isGround && frame.minX == screen.minX && frame.minY == screen.minY
    }

    func height(atGlobalX x: CGFloat) -> CGFloat {
        let i = Int((x - frame.minX) / Surface.colW)
        guard i >= 0, i < heights.count else { return 0 }
        return heights[i]
    }
}

/// Global snow model shared by all screens: window tracking, snow piles, shovel and wind.
@MainActor
final class SnowWorld {
    static let shared = SnowWorld()

    let tracker = WindowTracker()
    private(set) var windows: [TrackedWindow] = []
    private var windowIndex: [CGWindowID: Int] = [:]
    private(set) var surfaces: [Int: Surface] = [:]
    private(set) var activeSurfaces: [Surface] = []
    /// Frames of the screens that currently show a native full-screen window.
    private var fullScreenFrames: [CGRect] = []
    private var hiddenWindows: [CGWindowID: TimeInterval] = [:]
    private var lastHiddenCheck: TimeInterval = 0
    private var screensSignature = ""
    private var lastTick: TimeInterval = 0

    private(set) var pendingClumps: [Clump] = []
    private(set) var mouse = NSEvent.mouseLocation
    private(set) var mouseVel = CGVector.zero
    private(set) var shovelActive = false
    var decoShovel = false
    private(set) var time: TimeInterval = 0
    private(set) var windSpeed: CGFloat = 0
    var blizzardUntil: TimeInterval = 0

    var isBlizzard: Bool { time < blizzardUntil }

    private var settings: AppSettings { AppSettings.shared }

    var maxPile: CGFloat { CGFloat(settings.maxPile) }

    /// Highest snow allowed on a surface: deeper on the ground, thin on windows touching the menu bar,
    /// none on full-screen windows.
    func pileCap(_ s: Surface) -> CGFloat {
        if s.isGround { return maxPile * 1.4 }
        if s.inFullScreen { return 0 }
        return s.touchesTop ? min(maxPile, Surface.topEdgePile) : maxPile
    }

    /// Whether a window's top edge reaches the top of the usable area of a screen it overlaps,
    /// i.e. sits right under the menu bar. Covers native full screen and maximized windows as well
    /// as any window moved up to the menu bar (small margin allowed for tiling gaps).
    static func touchesTop(_ f: CGRect, screens: [NSScreen]) -> Bool {
        let tol: CGFloat = 24
        return screens.contains { sc in
            let v = sc.visibleFrame
            return f.maxX > v.minX && f.minX < v.maxX
                && f.maxY >= v.maxY - tol && f.maxY <= sc.frame.maxY + tol
        }
    }

    /// Whether the screen with this frame currently shows a native full-screen window.
    func isFullScreen(_ screen: CGRect) -> Bool { fullScreenFrames.contains(screen) }

    /// Whether `screen` shows a native full-screen window (or two in Split View). Such a window reaches
    /// from the bottom of the screen to its top, or to the camera housing on screens that have one.
    /// A maximized window has the same frame there when the Dock is hidden, so the menu bar backdrop,
    /// which only exists on a normal desktop, must be missing too.
    private static func showsFullScreen(_ screen: NSScreen, windows: [TrackedWindow], backdrops: [CGRect]) -> Bool {
        let tol: CGFloat = 4
        let f = screen.frame
        let top = f.maxY - screen.safeAreaInsets.top
        let covered = windows.contains { w in
            w.frame.midX > f.minX && w.frame.midX < f.maxX
                && abs(w.frame.minY - f.minY) <= tol
                && w.frame.maxY >= top - tol && w.frame.maxY <= f.maxY + tol
        }
        guard covered else { return false }
        return !backdrops.contains {
            // The window server also has a screen-sized window there that stays in full screen.
            $0.height < f.height / 2 && $0.midX > f.minX && $0.midX < f.maxX && abs($0.maxY - f.maxY) <= tol
        }
    }

    // MARK: Ticking

    /// Called by every scene each frame; runs the shared simulation at most once per frame.
    func tickIfNeeded() {
        let now = CACurrentMediaTime()
        if lastTick == 0 { lastTick = now - 1.0 / 60 }
        let dt = now - lastTick
        guard dt >= 1.0 / 100 else { return }
        lastTick = now
        tick(dt: CGFloat(min(dt, 0.1)), now: now)
    }

    private func tick(dt: CGFloat, now: TimeInterval) {
        time = now
        pendingClumps.removeAll(keepingCapacity: true)
        updateMouse(dt: dt)
        updateWind()
        syncGrounds()
        syncWindows(dt: dt, now: now)
        computeSpans()
        activeSurfaces = surfaces.values.filter { isEnabled($0) }
        for s in activeSurfaces where s.active { relax(s, dt: dt) }
        applyShovel()
        DecorationStore.shared.tick(dt: dt)
        SantaController.shared.tick(dt: dt)
        PlowController.shared.tick(dt: dt)
    }

    private func isEnabled(_ s: Surface) -> Bool {
        guard s.visible else { return false }
        return s.isGround ? settings.pileOnGround : settings.pileOnWindows
    }

    private func updateMouse(dt: CGFloat) {
        let m = NSEvent.mouseLocation
        var raw = CGVector(dx: (m.x - mouse.x) / dt, dy: (m.y - mouse.y) / dt)
        let len = raw.length
        if len > 5000 { raw = CGVector(dx: raw.dx / len * 5000, dy: raw.dy / len * 5000) }
        mouseVel = CGVector(dx: mouseVel.dx * 0.5 + raw.dx * 0.5, dy: mouseVel.dy * 0.5 + raw.dy * 0.5)
        mouse = m
        let appState = AppState.shared
        shovelActive = decoShovel || (!appState.decoMode && settings.shovelModifier.isActive(NSEvent.modifierFlags))
    }

    private func updateWind() {
        let t = CGFloat(time)
        var w = CGFloat(settings.wind) * 110
        if settings.gusts {
            w += sin(t * 0.21) * sin(t * 0.53 + 1) * 60 + sin(t * 1.7) * 8
        }
        if isBlizzard { w += 160 + sin(t * 0.4) * 90 }
        windSpeed = w
    }

    // MARK: Surfaces

    private var lastGroundCheck: TimeInterval = 0

    private func syncGrounds() {
        guard time - lastGroundCheck > 1 else { return }
        lastGroundCheck = time
        let screens = NSScreen.screens
        let sig = screens.map { NSStringFromRect($0.frame) }.joined(separator: "|")
        guard sig != screensSignature else { return }
        screensSignature = sig
        for key in surfaces.keys where key < 0 { surfaces[key] = nil }
        for (i, sc) in screens.enumerated() {
            let f = sc.frame
            let s = Surface(key: -(i + 1), isGround: true, frame: CGRect(x: f.minX, y: f.minY, width: f.width, height: 0))
            surfaces[s.key] = s
        }
    }

    private func syncWindows(dt: CGFloat, now: TimeInterval) {
        let list = tracker.onScreenWindows()
        windows = list
        windowIndex.removeAll(keepingCapacity: true)
        var seen = Set<Int>()
        let screens = NSScreen.screens
        fullScreenFrames = screens
            .filter { Self.showsFullScreen($0, windows: list, backdrops: tracker.backdrops) }
            .map(\.frame)
        for (i, w) in list.enumerated() {
            windowIndex[w.id] = i
            let key = Int(w.id)
            seen.insert(key)
            hiddenWindows[w.id] = nil
            if let s = surfaces[key] {
                update(s, to: w.frame, dt: dt, now: now)
                s.visible = true
                s.lastSeen = now
                s.touchesTop = Self.touchesTop(w.frame, screens: screens)
                s.inFullScreen = s.touchesTop && isInFullScreen(w.frame)
            } else {
                let s = Surface(key: key, isGround: false, frame: w.frame)
                s.corner = WindowTracker.cornerRadius
                s.lastSeen = now
                s.touchesTop = Self.touchesTop(w.frame, screens: screens)
                s.inFullScreen = s.touchesTop && isInFullScreen(w.frame)
                surfaces[key] = s
            }
        }
        // Windows that vanished: hidden (other Space / minimized) or closed.
        let vanished = surfaces.values.filter { !$0.isGround && $0.visible && !seen.contains($0.key) }
        for s in vanished {
            s.visible = false
            let id = CGWindowID(s.key)
            if tracker.exists(id) {
                hiddenWindows[id] = now
            } else {
                shed(s, fraction: 1, vel: .zero, maxClumps: 120)
                surfaces[s.key] = nil
            }
        }
        if now - lastHiddenCheck > 3 {
            lastHiddenCheck = now
            for (id, since) in hiddenWindows {
                if !tracker.exists(id) || now - since > 3600 {
                    hiddenWindows[id] = nil
                    surfaces[Int(id)] = nil
                }
            }
        }
    }

    private func isInFullScreen(_ f: CGRect) -> Bool {
        fullScreenFrames.contains { $0.contains(CGPoint(x: f.midX, y: f.midY)) }
    }

    private func update(_ s: Surface, to newFrame: CGRect, dt: CGFloat, now: TimeInterval) {
        let old = s.frame
        if abs(newFrame.width - old.width) > 0.5 {
            let n = max(1, Int(ceil(newFrame.width / Surface.colW)))
            let shift = Int(((newFrame.minX - old.minX) / Surface.colW).rounded())
            var nh = [CGFloat](repeating: 0, count: n)
            for j in 0..<n {
                let k = j + shift
                if k >= 0 && k < s.heights.count { nh[j] = s.heights[k] }
            }
            var acc: CGFloat = 0
            for k in 0..<s.heights.count {
                let j = k - shift
                if j < 0 || j >= n {
                    acc += s.heights[k]
                    if acc > 4 {
                        emit(Clump(pos: CGPoint(x: old.minX + CGFloat(k) * Surface.colW, y: old.maxY + s.heights[k]),
                                   vel: CGVector(dx: .rnd(-40, 40), dy: .rnd(0, 60)), size: .rnd(2.5, 4.5)))
                        acc = 0
                    }
                }
            }
            s.heights = nh
            s.version += 1
        }

        // Shake detection: count fast direction reversals.
        let dx = newFrame.minX - old.minX
        let dy = newFrame.maxY - old.maxY
        var v = CGVector(dx: dx / dt, dy: dy / dt)
        if abs(dx) > 1500 || abs(dy) > 1500 { v = .zero }
        s.smoothVel = CGVector(dx: s.smoothVel.dx * 0.55 + v.dx * 0.45, dy: s.smoothVel.dy * 0.55 + v.dy * 0.45)
        s.frame = newFrame
        guard settings.shakeOff, s.active else { return }

        let sv = s.smoothVel
        let axisV = abs(sv.dx) >= abs(sv.dy) ? sv.dx : sv.dy
        let sign = axisV > 350 ? 1 : (axisV < -350 ? -1 : 0)
        if sign != 0 && sign != s.lastSign {
            if s.lastSign != 0 { s.reversals.append(now) }
            s.lastSign = sign
        }
        s.reversals.removeAll { now - $0 > 0.9 }
        if s.reversals.count >= 2 {
            shed(s, fraction: 0.16, vel: sv, maxClumps: 25)
        } else if sv.length > 2600 {
            shed(s, fraction: 0.03, vel: sv, maxClumps: 6)
        }
    }

    private func computeSpans() {
        for (idx, w) in windows.enumerated() {
            guard let s = surfaces[Int(w.id)] else { continue }
            var spans: [ClosedRange<CGFloat>] = [0...w.frame.width]
            let y = w.frame.maxY
            for j in 0..<idx {
                let f = windows[j].frame
                if f.minY <= y + 12 && f.maxY >= y - 2 {
                    spans = Self.subtract(spans, (f.minX - w.frame.minX)...(f.maxX - w.frame.minX))
                    if spans.isEmpty { break }
                }
            }
            if spans != s.spans {
                s.spans = spans
                s.spanVersion += 1
            }
        }
    }

    private static func subtract(_ spans: [ClosedRange<CGFloat>], _ cut: ClosedRange<CGFloat>) -> [ClosedRange<CGFloat>] {
        var out: [ClosedRange<CGFloat>] = []
        for sp in spans {
            if cut.upperBound <= sp.lowerBound || cut.lowerBound >= sp.upperBound {
                out.append(sp)
                continue
            }
            if cut.lowerBound - sp.lowerBound > 4 { out.append(sp.lowerBound...cut.lowerBound) }
            if sp.upperBound - cut.upperBound > 4 { out.append(cut.upperBound...sp.upperBound) }
        }
        return out
    }

    private func relax(_ s: Surface, dt: CGFloat) {
        let n = s.heights.count
        guard n > 1 else { return }
        let cap = pileCap(s)
        let repose: CGFloat = 1.3
        let meltRate = CGFloat(settings.melt) * 0.06 * dt
        var maxH: CGFloat = 0
        s.heights.withUnsafeMutableBufferPointer { h in
            for _ in 0..<2 {
                for i in 0..<(n - 1) {
                    let d = h[i] - h[i + 1]
                    if d > repose {
                        let m = (d - repose) * 0.25
                        h[i] -= m; h[i + 1] += m
                    } else if d < -repose {
                        let m = (-d - repose) * 0.25
                        h[i] += m; h[i + 1] -= m
                    }
                }
            }
            if !s.isGround {
                let edge: CGFloat = 2
                if h[0] > edge { let m = (h[0] - edge) * 0.3; h[0] -= m; s.spillLeft += m }
                if h[n - 1] > edge { let m = (h[n - 1] - edge) * 0.3; h[n - 1] -= m; s.spillRight += m }
            }
            for i in 0..<n {
                var v = h[i]
                if v > cap { v = cap }
                if meltRate > 0 && v > 0 { v = max(0, v - meltRate) }
                h[i] = v
                if v > maxH { maxH = v }
            }
        }
        if s.spillLeft > 5 {
            emit(Clump(pos: CGPoint(x: s.frame.minX - 2, y: s.baseY - s.corner * 0.6 + 2), vel: CGVector(dx: .rnd(-50, -10), dy: .rnd(0, 30)), size: .rnd(2.5, 4)))
            s.spillLeft = 0
        }
        if s.spillRight > 5 {
            emit(Clump(pos: CGPoint(x: s.frame.maxX + 2, y: s.baseY - s.corner * 0.6 + 2), vel: CGVector(dx: .rnd(10, 50), dy: .rnd(0, 30)), size: .rnd(2.5, 4)))
            s.spillRight = 0
        }
        if maxH < 0.01 { s.active = false }
        // Relaxation and melting change heights only slightly; avoid forcing a redraw every frame.
        if time - s.lastRelaxBump > 0.15 {
            s.lastRelaxBump = time
            s.version += 1
        }
    }

    private func shed(_ s: Surface, fraction: CGFloat, vel: CGVector, maxClumps: Int) {
        guard s.active else { return }
        var acc: CGFloat = 0
        var budget = maxClumps
        let step = max(1, s.heights.count / max(1, maxClumps))
        for i in s.heights.indices {
            let take = s.heights[i] * fraction
            s.heights[i] -= take
            acc += take
            if acc > 3 && budget > 0 && i % step == 0 {
                let x = s.frame.minX + (CGFloat(i) + 0.5) * Surface.colW
                if s.spanContains(x - s.frame.minX) {
                    emit(Clump(pos: CGPoint(x: x, y: s.baseY + s.edgeY(column: i) + s.heights[i] + 2),
                               vel: CGVector(dx: vel.dx * 0.5 + .rnd(-70, 70), dy: max(0, vel.dy * 0.4) + .rnd(30, 220)),
                               size: min(7, 2 + acc * 0.25)))
                    budget -= 1
                }
                acc = 0
            }
        }
        s.version += 1
    }

    func emit(_ c: Clump) {
        guard pendingClumps.count < 400 else { return }
        pendingClumps.append(c)
    }

    /// Hands every pending clump inside `rect` to the calling scene.
    func takeClumps(in rect: CGRect) -> [Clump] {
        guard !pendingClumps.isEmpty else { return [] }
        var mine: [Clump] = []
        pendingClumps.removeAll { c in
            if rect.contains(c.pos) { mine.append(c); return true }
            return false
        }
        return mine
    }

    // MARK: Snow interaction

    /// Finds the highest snow surface crossed by a particle moving from y0 down to y1 at x.
    /// `screen` restricts ground surfaces to that screen's own bottom edge (screens can be stacked).
    func landing(x: CGFloat, y0: CGFloat, y1: CGFloat, anySurface: Bool = false, screen: CGRect? = nil) -> (Surface, CGFloat)? {
        var best: (Surface, CGFloat)?
        let candidates = anySurface ? surfaces.values.filter { $0.visible } : activeSurfaces
        for s in candidates {
            guard x >= s.frame.minX, x < s.frame.maxX else { continue }
            if s.isGround, let screen, !s.isGround(of: screen) { continue }
            let rel = x - s.frame.minX
            if !s.isGround && !s.spanContains(rel) { continue }
            let i = min(s.heights.count - 1, Int(rel / Surface.colW))
            let top = s.baseY + s.edgeY(column: i) + s.heights[i]
            if y0 >= top - 1.5 && y1 <= top {
                if best == nil || top > best!.1 { best = (s, top) }
            }
        }
        return best
    }

    func addSnow(_ s: Surface, x: CGFloat, amount: CGFloat) {
        let n = s.heights.count
        let i = Int((x - s.frame.minX) / Surface.colW)
        let cap = pileCap(s)
        let kernel: [(Int, CGFloat)] = [(-2, 0.1), (-1, 0.2), (0, 0.4), (1, 0.2), (2, 0.1)]
        for (k, w) in kernel {
            let j = i + k
            guard j >= 0, j < n else { continue }
            s.heights[j] = min(cap, s.heights[j] + amount * w)
        }
        s.active = true
        s.version += 1
    }

    private func applyShovel() {
        guard shovelActive else { return }
        let r: CGFloat = 26
        let p = mouse
        var budget = 30
        for s in activeSurfaces where s.active {
            guard p.x + r >= s.frame.minX, p.x - r <= s.frame.maxX,
                  p.y >= s.baseY - r, p.y <= s.baseY + maxPile * 1.4 + r else { continue }
            let n = s.heights.count
            let i0 = max(0, Int((p.x - r - s.frame.minX) / Surface.colW))
            let i1 = min(n - 1, Int((p.x + r - s.frame.minX) / Surface.colW))
            guard i0 <= i1 else { continue }
            var acc: CGFloat = 0
            var changed = false
            for i in i0...i1 {
                let cx = s.frame.minX + (CGFloat(i) + 0.5) * Surface.colW
                if !s.spanContains(cx - s.frame.minX) { continue }
                let dx = cx - p.x
                let half = sqrt(max(0, r * r - dx * dx))
                let edge = s.edgeY(column: i)
                let limit = max(0, p.y - half - s.baseY - edge)
                if s.heights[i] > limit {
                    acc += s.heights[i] - limit
                    s.heights[i] = limit
                    changed = true
                    if acc > 2.5 && budget > 0 {
                        let up = max(140, abs(mouseVel.dx) * 0.25) + .rnd(0, 160) + max(0, mouseVel.dy * 0.3)
                        emit(Clump(pos: CGPoint(x: cx, y: s.baseY + edge + limit + 3),
                                   vel: CGVector(dx: mouseVel.dx * 0.55 + .rnd(-60, 60), dy: up),
                                   size: min(7, 2 + acc * 0.35)))
                        acc = 0
                        budget -= 1
                    }
                }
            }
            if changed { s.version += 1 }
        }
    }

    /// Removes snow around a point (used when building a snowman). Returns how much was taken.
    @discardableResult
    func consumeSnow(around p: CGPoint, radius: CGFloat) -> CGFloat {
        var total: CGFloat = 0
        for s in activeSurfaces where s.active {
            guard p.x + radius >= s.frame.minX, p.x - radius <= s.frame.maxX,
                  abs(p.y - s.baseY) < maxPile * 1.4 + 20 else { continue }
            for i in s.heights.indices {
                let cx = s.frame.minX + (CGFloat(i) + 0.5) * Surface.colW
                let d = abs(cx - p.x)
                guard d < radius else { continue }
                let take = s.heights[i] * 0.75 * (1 - d / radius)
                s.heights[i] -= take
                total += take
            }
            s.version += 1
        }
        return total
    }

    func clearAllSnow() {
        for s in surfaces.values {
            for i in s.heights.indices { s.heights[i] = 0 }
            s.active = false
            s.version += 1
        }
    }

    func startBlizzard(seconds: TimeInterval = 30) {
        blizzardUntil = CACurrentMediaTime() + seconds
    }

    // MARK: Window queries

    func windowState(_ id: CGWindowID) -> WindowState {
        if let i = windowIndex[id] { return .visible(windows[i].frame) }
        if hiddenWindows[id] != nil { return .hidden }
        return .gone
    }

    /// The on-screen window with this ID, if any.
    func window(_ id: CGWindowID) -> TrackedWindow? {
        windowIndex[id].map { windows[$0] }
    }

    /// Treats an existing window that is not on screen (restored decorations on another Space) as hidden, not closed.
    func adoptHidden(_ id: CGWindowID) {
        if windowIndex[id] == nil { hiddenWindows[id] = time }
    }

    func frontWindow(containing p: CGPoint, margin: CGFloat = 0) -> TrackedWindow? {
        windows.first { $0.frame.insetBy(dx: -margin, dy: -margin).contains(p) }
    }

    /// True when `p` (on a window) is not covered by any window in front of it.
    func isPointVisible(_ p: CGPoint, on id: CGWindowID) -> Bool {
        guard let idx = windowIndex[id] else { return false }
        for j in 0..<idx where windows[j].frame.insetBy(dx: 2, dy: 2).contains(p) { return false }
        return true
    }

    func screenFrame(containing p: CGPoint) -> CGRect? {
        NSScreen.screens.first { $0.frame.contains(p) }?.frame
    }
}
