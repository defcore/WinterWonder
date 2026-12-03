import AppKit
import AVFoundation

/// Attachment point of a decoration: either a fixed global point or a point relative to a window's top edge.
struct Anchor {
    var windowID: CGWindowID?
    /// For windows: offset from the window's top-left (or top-right if `fromRight`) corner. Otherwise a global point.
    var offset: CGPoint
    var fromRight = false
}

enum Resolved {
    case point(CGPoint)
    case hidden
    case gone
}

enum OrnamentKind: Equatable {
    case bauble(Int)
    case sticker(String)
    case hat
    case snowman
    case gift
    case splat
    case debris(Int)

    var isHanging: Bool {
        switch self {
        case .bauble, .sticker: return true
        default: return false
        }
    }

    /// Pendulum length used for swing physics.
    var hangLength: CGFloat {
        switch self {
        case .bauble: return 40
        case .sticker: return 28
        default: return 30
        }
    }

    var isGift: Bool { if case .gift = self { return true } else { return false } }
}

@MainActor
final class Ornament {
    let id = UUID()
    var kind: OrnamentKind
    var anchor: Anchor?
    var pos: CGPoint
    var visible = true
    var angle: CGFloat = 0
    var angVel: CGFloat = 0
    var prevAnchor: CGPoint?
    var prevAnchorVel = CGVector.zero
    var vel = CGVector.zero
    var ttl: CGFloat?
    var age: CGFloat = 0
    var autoHat: CGWindowID?
    var tilt: CGFloat = 0
    var dead = false

    init(kind: OrnamentKind, anchor: Anchor?, pos: CGPoint) {
        self.kind = kind
        self.anchor = anchor
        self.pos = pos
    }

    /// Point used for hit testing (the visible body, not the hook).
    var hitPoint: CGPoint {
        if kind.isHanging {
            let l = kind.hangLength
            return CGPoint(x: pos.x + l * sin(angle), y: pos.y - l * cos(angle))
        }
        switch kind {
        case .snowman: return CGPoint(x: pos.x, y: pos.y + 36)
        case .hat, .gift: return CGPoint(x: pos.x, y: pos.y + 16)
        default: return pos
        }
    }
}

@MainActor
final class LightString {
    let id = UUID()
    var a: Anchor
    var b: Anchor
    let restLength: CGFloat
    let bulbCount: Int
    let seed: Int
    var sag: CGFloat = 0
    var sagVel: CGFloat = 0
    var pa = CGPoint.zero
    var pb = CGPoint.zero
    var visible = true
    var prevMid: CGPoint?
    var prevMidVel = CGVector.zero
    var dead = false

    /// `restLength` and `seed` are given when a saved string is restored, otherwise derived from the endpoints.
    init(a: Anchor, b: Anchor, pa: CGPoint, pb: CGPoint, restLength: CGFloat? = nil, seed: Int? = nil) {
        self.a = a
        self.b = b
        self.pa = pa
        self.pb = pb
        let dist = pa.distance(to: pb)
        self.restLength = max(40, restLength ?? dist * 1.12)
        self.seed = seed ?? Int.random(in: 0..<10_000)
        bulbCount = max(2, Int(self.restLength / 24))
        sag = dist < self.restLength ? sqrt(3 * dist * (self.restLength - dist) / 8) : 0
    }

    func point(at t: CGFloat) -> CGPoint {
        CGPoint(x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t - 4 * sag * t * (1 - t))
    }

    func tangentAngle(at t: CGFloat) -> CGFloat {
        let dx = pb.x - pa.x
        let dy = (pb.y - pa.y) - 4 * sag * (1 - 2 * t)
        return atan2(dy, dx)
    }
}

struct Popup {
    let id = UUID()
    var text: String
    var pos: CGPoint
    var age: CGFloat = 0
    var ttl: CGFloat
}

enum BurstKind { case confetti, snow, sparkle }

struct Burst {
    var pos: CGPoint
    var kind: BurstKind
    var count: Int
}

/// All placed decorations, light strings, popups and their physics.
@MainActor
final class DecorationStore {
    static let shared = DecorationStore()

    private(set) var ornaments: [Ornament] = []
    private(set) var lights: [LightString] = []
    private(set) var popups: [Popup] = []
    private var pendingBursts: [Burst] = []

    private var world: SnowWorld { SnowWorld.shared }
    private var settings: AppSettings { AppSettings.shared }

    static var giftMessages: [String] { L(list: wwGifts) }

    // MARK: Tick

    func tick(dt: CGFloat) {
        pendingBursts.removeAll(keepingCapacity: true)
        DecorationPersistence.shared.tick(dt: dt)
        syncAutoHats()
        for o in ornaments { update(o, dt: dt) }
        ornaments.removeAll { $0.dead }
        for l in lights { update(l, dt: dt) }
        lights.removeAll { $0.dead }
        for i in popups.indices { popups[i].age += dt }
        popups.removeAll { $0.age > $0.ttl }
    }

    func resolve(_ a: Anchor) -> Resolved {
        guard let id = a.windowID else { return .point(a.offset) }
        switch world.windowState(id) {
        case .visible(let f):
            return .point(CGPoint(x: (a.fromRight ? f.maxX : f.minX) + a.offset.x, y: f.maxY + a.offset.y))
        case .hidden:
            return .hidden
        case .gone:
            return .gone
        }
    }

    private func update(_ o: Ornament, dt: CGFloat) {
        o.age += dt
        if let ttl = o.ttl, o.age > ttl { o.dead = true; return }

        guard let a = o.anchor else { updateFalling(o, dt: dt); return }

        switch resolve(a) {
        case .gone:
            o.anchor = nil
            o.visible = true
            o.vel = CGVector(dx: .rnd(-60, 60), dy: .rnd(20, 120))
            o.angVel = .rnd(-4, 4)
            if o.autoHat != nil { o.ttl = o.age + 6 }
        case .hidden:
            o.visible = false
            o.prevAnchor = nil
        case .point(let p):
            if case .splat = o.kind, var an = o.anchor {
                an.offset.y -= 3 * dt
                o.anchor = an
            }
            if let id = a.windowID {
                o.visible = world.isPointVisible(CGPoint(x: p.x, y: p.y - 4), on: id)
            } else {
                o.visible = true
            }
            var accel = CGVector.zero
            if let prev = o.prevAnchor {
                let v = CGVector(dx: (p.x - prev.x) / dt, dy: (p.y - prev.y) / dt)
                if p.distance(to: prev) > 300 {
                    o.prevAnchorVel = .zero
                } else {
                    accel = CGVector(dx: (v.dx - o.prevAnchorVel.dx) / dt, dy: (v.dy - o.prevAnchorVel.dy) / dt)
                    o.prevAnchorVel = v
                }
            }
            o.prevAnchor = p
            o.pos = p
            if o.kind.isHanging { swing(o, accel: accel, dt: dt) }
        }
    }

    private func swing(_ o: Ornament, accel: CGVector, dt: CGFloat) {
        let l = o.kind.hangLength
        let ax = max(-30000, min(30000, accel.dx))
        let ay = max(-30000, min(30000, accel.dy))
        let g = max(300, 2000 + ay)
        // Mouse flick: brushing past an ornament sets it swinging.
        let m = world.mouse
        let mv = world.mouseVel
        if o.visible && m.distance(to: o.hitPoint) < 24 && abs(mv.dx) > 120 {
            o.angVel += max(-1.2, min(1.2, mv.dx * 0.0016))
        }
        let angAcc = -(g / l) * sin(o.angle) - (ax / l) * cos(o.angle) - 1.6 * o.angVel
        o.angVel += angAcc * dt
        o.angle += o.angVel * dt
        o.angle = max(-1.5, min(1.5, o.angle))
    }

    private func updateFalling(_ o: Ornament, dt: CGFloat) {
        o.vel.dy -= 1300 * dt
        o.angle += o.angVel * dt
        let y0 = o.pos.y
        o.pos = CGPoint(x: o.pos.x + o.vel.dx * dt, y: o.pos.y + o.vel.dy * dt)
        if o.vel.dy < 0, let (s, _) = world.landing(x: o.pos.x, y0: y0, y1: o.pos.y, anySurface: true) {
            if s.isGround {
                o.anchor = Anchor(windowID: nil, offset: CGPoint(x: o.pos.x, y: s.baseY + 1))
            } else {
                o.anchor = Anchor(windowID: CGWindowID(s.key), offset: CGPoint(x: o.pos.x - s.frame.minX, y: 0))
            }
            o.vel = .zero
            o.angle = 0
            o.angVel = 0
            o.prevAnchor = nil
            if case .debris = o.kind { o.ttl = o.age + 3 }
            if o.kind.isGift { pendingBursts.append(Burst(pos: o.pos, kind: .snow, count: 10)) }
            return
        }
        let lowest = NSScreen.screens.map { $0.frame.minY }.min() ?? 0
        if o.pos.y < lowest - 150 { o.dead = true }
    }

    private func update(_ l: LightString, dt: CGFloat) {
        let ra = resolve(l.a), rb = resolve(l.b)
        if case .gone = ra { breakString(l); return }
        if case .gone = rb { breakString(l); return }
        guard case .point(let pa) = ra, case .point(let pb) = rb else {
            l.visible = false
            l.prevMid = nil
            return
        }
        l.visible = true
        l.pa = pa
        l.pb = pb
        let dist = pa.distance(to: pb)
        if dist > l.restLength * 1.6 { breakString(l); return }

        let target = dist < l.restLength ? sqrt(3 * dist * (l.restLength - dist) / 8) : 0
        let mid = CGPoint(x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2)
        if let prev = l.prevMid {
            let v = CGVector(dx: (mid.x - prev.x) / dt, dy: (mid.y - prev.y) / dt)
            if mid.distance(to: prev) < 300 {
                let ay = (v.dy - l.prevMidVel.dy) / dt
                l.sagVel += max(-4000, min(4000, ay)) * dt * 0.35
            }
            l.prevMidVel = v
        }
        l.prevMid = mid
        l.sagVel += (target - l.sag) * 70 * dt
        l.sagVel *= exp(-2.5 * dt)
        l.sag = max(-target * 0.3, l.sag + l.sagVel * dt)
    }

    private func breakString(_ l: LightString) {
        guard !l.dead else { return }
        l.dead = true
        let n = min(l.bulbCount, 30)
        for i in 0..<n {
            let p = l.point(at: (CGFloat(i) + 0.5) / CGFloat(n))
            let o = Ornament(kind: .debris(i + l.seed), anchor: nil, pos: p)
            o.vel = CGVector(dx: .rnd(-90, 90), dy: .rnd(0, 160))
            o.angVel = .rnd(-8, 8)
            o.ttl = 6
            ornaments.append(o)
        }
        pendingBursts.append(Burst(pos: l.point(at: 0.5), kind: .sparkle, count: 24))
        Sound.play("Glass")
    }

    private func syncAutoHats() {
        if !settings.windowHats {
            if ornaments.contains(where: { $0.autoHat != nil && $0.anchor != nil }) {
                ornaments.removeAll { $0.autoHat != nil }
            }
            return
        }
        var hatted = Set<CGWindowID>()
        for o in ornaments { if let id = o.autoHat { hatted.insert(id) } }
        for w in world.windows where w.frame.width >= 220 && !hatted.contains(w.id) {
            let a = Anchor(windowID: w.id, offset: CGPoint(x: -min(80, w.frame.width * 0.2), y: -7), fromRight: true)
            let o = Ornament(kind: .hat, anchor: a, pos: .zero)
            o.autoHat = w.id
            o.tilt = -0.32
            ornaments.append(o)
        }
    }

    // MARK: Placement

    func anchor(at p: CGPoint, snapTop: Bool) -> Anchor {
        if let w = world.frontWindow(containing: p, margin: 6) {
            var offY = p.y - w.frame.maxY
            if snapTop && offY > -28 { offY = 0 }
            offY = min(0, offY)
            return Anchor(windowID: w.id, offset: CGPoint(x: p.x - w.frame.minX, y: offY))
        }
        return Anchor(windowID: nil, offset: p)
    }

    func place(_ kind: OrnamentKind, at p: CGPoint) {
        var a = anchor(at: p, snapTop: true)
        if kind == .snowman, a.windowID == nil, let sf = world.screenFrame(containing: p), p.y - sf.minY < world.maxPile * 1.4 + 40 {
            a.offset.y = sf.minY + 1
            world.consumeSnow(around: CGPoint(x: p.x, y: sf.minY), radius: 40)
        } else if kind == .snowman, a.windowID != nil, a.offset.y == 0 {
            world.consumeSnow(around: CGPoint(x: p.x, y: p.y), radius: 40)
        }
        let o = Ornament(kind: kind, anchor: a, pos: p)
        if kind == .hat { o.tilt = .rnd(-0.35, 0.35) }
        if kind.isHanging { o.angVel = .rnd(-2, 2) }
        ornaments.append(o)
        pendingBursts.append(Burst(pos: o.hitPoint, kind: .sparkle, count: 8))
    }

    /// Adds decorations read back from disk, without effects.
    func restore(_ restored: [Ornament], lights restoredLights: [LightString]) {
        ornaments.append(contentsOf: restored)
        lights.append(contentsOf: restoredLights)
    }

    func addLights(from a: Anchor, _ pa: CGPoint, to b: Anchor, _ pb: CGPoint) {
        lights.append(LightString(a: a, b: b, pa: pa, pb: pb))
        pendingBursts.append(Burst(pos: pa, kind: .sparkle, count: 6))
        pendingBursts.append(Burst(pos: pb, kind: .sparkle, count: 6))
    }

    func addSplat(at p: CGPoint) {
        let o = Ornament(kind: .splat, anchor: anchor(at: p, snapTop: false), pos: p)
        o.ttl = 9
        o.tilt = .rnd(-0.6, 0.6)
        ornaments.append(o)
        pendingBursts.append(Burst(pos: p, kind: .snow, count: 22))
        for orn in ornaments where orn.kind.isHanging && orn.hitPoint.distance(to: p) < 90 {
            orn.angVel += (orn.hitPoint.x > p.x ? 1 : -1) * .rnd(2, 5)
        }
        Sound.play("Pop")
    }

    func dropGift(at p: CGPoint, vel: CGVector) {
        let gifts = ornaments.filter { $0.kind.isGift }
        if gifts.count >= 12, let oldest = gifts.first { oldest.dead = true }
        let o = Ornament(kind: .gift, anchor: nil, pos: p)
        o.vel = vel
        o.angVel = .rnd(-3, 3)
        ornaments.append(o)
    }

    func gift(near p: CGPoint) -> Ornament? {
        ornaments.first { $0.kind.isGift && $0.anchor != nil && $0.visible && $0.hitPoint.distance(to: p) < 26 }
    }

    func openGift(_ o: Ornament) {
        o.dead = true
        pendingBursts.append(Burst(pos: o.hitPoint, kind: .confetti, count: 50))
        let msg = Self.giftMessages.randomElement() ?? "Ho ho ho!"
        popups.append(Popup(text: msg, pos: CGPoint(x: o.pos.x, y: o.pos.y + 60), ttl: 5))
        Sound.play("Pop")
    }

    func say(_ text: String, at p: CGPoint, ttl: CGFloat = 3) {
        popups.append(Popup(text: text, pos: p, ttl: ttl))
    }

    /// Removes the closest decoration or light string near `p`.
    func erase(near p: CGPoint) {
        if let o = ornaments.filter({ $0.visible && $0.hitPoint.distance(to: p) < 30 })
            .min(by: { $0.hitPoint.distance(to: p) < $1.hitPoint.distance(to: p) }) {
            if o.autoHat != nil {
                // Auto hats come back while the option is on; knock it off for fun instead.
                o.anchor = nil
                o.vel = CGVector(dx: .rnd(-120, 120), dy: 200)
                o.angVel = .rnd(-6, 6)
                o.ttl = o.age + 4
            } else {
                o.dead = true
            }
            pendingBursts.append(Burst(pos: o.hitPoint, kind: .sparkle, count: 10))
            return
        }
        for l in lights where l.visible {
            for k in 0...40 {
                if l.point(at: CGFloat(k) / 40).distance(to: p) < 16 {
                    breakString(l)
                    return
                }
            }
        }
    }

    func removeAll() {
        for o in ornaments { o.dead = true }
        ornaments.removeAll()
        lights.removeAll()
        popups.removeAll()
        DecorationPersistence.shared.clear()
    }

    func takeBursts(in rect: CGRect) -> [Burst] {
        guard !pendingBursts.isEmpty else { return [] }
        var mine: [Burst] = []
        pendingBursts.removeAll { b in
            if rect.contains(b.pos) { mine.append(b); return true }
            return false
        }
        return mine
    }

    func burst(_ b: Burst) { pendingBursts.append(b) }
}

// MARK: - Santa

@MainActor
final class SantaController {
    static let shared = SantaController()

    struct Flight {
        var start: TimeInterval
        var screen: CGRect
        var y: CGFloat
        var dir: CGFloat
        var speed: CGFloat
        var startX: CGFloat
        var duration: TimeInterval
        var giftTimes: [TimeInterval]
        var bubbleAt: TimeInterval
        var line: String
    }

    private(set) var flight: Flight?
    private(set) var position = CGPoint.zero
    private(set) var bubble: String?
    private var nextFlight: TimeInterval = 0
    private var lastFrequency: SantaFrequency?

    static var lines: [String] { L(list: wwSantaLines) }

    var isFlying: Bool { flight != nil }

    func tick(dt: CGFloat) {
        let now = SnowWorld.shared.time
        let freq = AppSettings.shared.santa
        if freq != lastFrequency {
            lastFrequency = freq
            schedule(now: now)
        }
        if flight == nil, nextFlight > 0, now >= nextFlight {
            callNow()
        }
        guard var f = flight else { return }
        let t = now - f.start
        let x = f.startX + f.dir * f.speed * CGFloat(t)
        let y = f.y + 26 * sin(CGFloat(t) * 1.6) + CGFloat(t) * 6
        position = CGPoint(x: x, y: y)
        bubble = (t > f.bubbleAt && t < f.bubbleAt + 2.8) ? f.line : nil
        if let gt = f.giftTimes.first, t >= gt {
            f.giftTimes.removeFirst()
            DecorationStore.shared.dropGift(at: CGPoint(x: x - f.dir * 20, y: y - 10),
                                            vel: CGVector(dx: f.dir * f.speed * 0.35, dy: 40))
            flight = f
        }
        if t > f.duration {
            flight = nil
            bubble = nil
            schedule(now: now)
        }
    }

    private func schedule(now: TimeInterval) {
        if let mean = AppSettings.shared.santa.meanInterval {
            nextFlight = now + mean * Double.random(in: 0.5...1.5)
        } else {
            nextFlight = 0
        }
    }

    func callNow() {
        let world = SnowWorld.shared
        let screen = world.screenFrame(containing: world.mouse) ?? NSScreen.main?.frame ?? .zero
        guard screen.width > 0 else { return }
        let dir: CGFloat = Bool.random() ? 1 : -1
        let speed: CGFloat = 280
        let startX = dir > 0 ? screen.minX - 280 : screen.maxX + 280
        let duration = TimeInterval((screen.width + 560) / speed)
        let gifts = Int.random(in: 1...2)
        let giftTimes = (0..<gifts).map { _ in duration * Double.random(in: 0.25...0.75) }.sorted()
        flight = Flight(start: world.time, screen: screen, y: screen.minY + screen.height * .rnd(0.5, 0.75),
                        dir: dir, speed: speed, startX: startX, duration: duration, giftTimes: giftTimes,
                        bubbleAt: duration * 0.3, line: Self.lines.randomElement() ?? "Ho ho ho!")
        if AppSettings.shared.sounds { Sound.speak(L("speech.santa")) }
    }
}

// MARK: - Sound

@MainActor
enum Sound {
    private static let synth = AVSpeechSynthesizer()

    static func play(_ name: String) {
        guard AppSettings.shared.sounds else { return }
        NSSound(named: NSSound.Name(name))?.play()
    }

    static func speak(_ text: String) {
        let u = AVSpeechUtterance(string: text)
        u.voice = AVSpeechSynthesisVoice(language: L10n.speechLocale)
        u.pitchMultiplier = 0.6
        u.rate = 0.42
        synth.speak(u)
    }
}
