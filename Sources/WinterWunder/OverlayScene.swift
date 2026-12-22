import AppKit
import SpriteKit

/// A falling snowflake or a thrown clump of snow, in global coordinates.
final class Particle {
    let node: SKSpriteNode
    var pos: CGPoint
    var vel: CGVector
    var size: CGFloat
    var phase: CGFloat
    var sway: CGFloat
    var spin: CGFloat
    var isClump: Bool
    /// Emoji rain from the advent calendar: drawn as emoji, adds no snow when it lands.
    var isEmoji = false
    var push = CGVector.zero

    init(node: SKSpriteNode, pos: CGPoint, vel: CGVector, size: CGFloat, isClump: Bool) {
        self.node = node
        self.pos = pos
        self.vel = vel
        self.size = size
        self.isClump = isClump
        phase = .rnd(0, 100)
        sway = .rnd(6, 22)
        spin = .rnd(-1.5, 1.5)
    }
}

private final class SurfaceRender {
    let node = SKShapeNode()
    let rim = SKShapeNode()
    var version = -1
    var spanVersion = -1
    var lastBuild: TimeInterval = 0
}

private final class OrnamentRender {
    let root = SKNode()
    var body: SKNode?
    var eyes: [SKShapeNode] = []
    var pupils: [SKShapeNode] = []
}

private final class LightRender {
    let root = SKNode()
    let wire = SKShapeNode()
    var bulbs: [SKSpriteNode] = []
    var glows: [SKSpriteNode] = []
}

/// Renders everything for one screen. Coordinates inside the scene are global minus `screenFrame.origin`.
@MainActor
final class OverlayScene: SKScene {
    let screenFrame: CGRect
    private var origin: CGPoint { screenFrame.origin }

    private let snowLayer = SKNode()
    private let decoLayer = SKNode()
    private let lightLayer = SKNode()
    private let particleLayer = SKNode()
    private let fxLayer = SKNode()
    private let cursorLayer = SKNode()

    private var particles: [Particle] = []
    private var pool: [SKSpriteNode] = []
    private var surfaceNodes: [Int: SurfaceRender] = [:]
    private var ornamentNodes: [UUID: OrnamentRender] = [:]
    private var lightNodes: [UUID: LightRender] = [:]
    private var popupNodes: [UUID: SKNode] = [:]
    private var santaNode: SKNode?
    private var santaGroup: SKNode?
    private var santaBubble: SKNode?
    private var santaBubbleText: String?
    private var reindeer: [SKNode] = []
    private var rudolphNose: SKShapeNode?
    private let plowView = PlowView()

    private var spawnAcc: CGFloat = 0
    private var emojiAcc: CGFloat = 0
    private var lastFrameTime: TimeInterval = 0

    private let shovelCursor = SKSpriteNode(texture: Tex.emoji("🪏"), size: CGSize(width: 40, height: 40))
    private let ghost = SKSpriteNode()
    private let lightPreview = SKShapeNode()
    private var lightDrag: (anchor: Anchor, point: CGPoint)?

    private let maxParticles = 1800
    private var settings: AppSettings { AppSettings.shared }
    private var world: SnowWorld { SnowWorld.shared }
    private var store: DecorationStore { DecorationStore.shared }

    init(screenFrame: CGRect) {
        self.screenFrame = screenFrame
        super.init(size: screenFrame.size)
        backgroundColor = .clear
        anchorPoint = .zero
        // Drawn by SKRenderer into a pixel viewport: keep the size in points and scale uniformly.
        scaleMode = .fill

        decoLayer.zPosition = 9
        snowLayer.zPosition = 10
        lightLayer.zPosition = 20
        particleLayer.zPosition = 30
        fxLayer.zPosition = 40
        cursorLayer.zPosition = 50
        [snowLayer, decoLayer, lightLayer, particleLayer, fxLayer, cursorLayer].forEach(addChild)

        shovelCursor.anchorPoint = CGPoint(x: 0.3, y: 0.15)
        shovelCursor.isHidden = true
        cursorLayer.addChild(shovelCursor)
        ghost.alpha = 0.75
        ghost.isHidden = true
        cursorLayer.addChild(ghost)
        lightPreview.strokeColor = NSColor(red: 0.15, green: 0.4, blue: 0.2, alpha: 0.9)
        lightPreview.lineWidth = 2
        lightPreview.isHidden = true
        cursorLayer.addChild(lightPreview)
    }

    required init?(coder: NSCoder) { fatalError("not supported") }

    private func local(_ p: CGPoint) -> CGPoint { CGPoint(x: p.x - origin.x, y: p.y - origin.y) }

    // MARK: Frame update

    override func update(_ currentTime: TimeInterval) {
        world.tickIfNeeded()
        let now = CACurrentMediaTime()
        // Step by the display's frame timestamps, which are evenly spaced, so flakes move the same
        // distance every frame even when the main thread runs this callback a little late.
        let dt = CGFloat(lastFrameTime == 0 ? 1.0 / 60 : max(0, min(0.1, currentTime - lastFrameTime)))
        lastFrameTime = currentTime

        spawnFlakes(dt: dt)
        spawnAdventExtras(dt: dt)
        for c in world.takeClumps(in: screenFrame.insetBy(dx: -6, dy: -6)) {
            addParticle(pos: c.pos, vel: c.vel, size: c.size, isClump: true)
        }
        updateParticles(dt: dt, now: now)
        syncSurfaces(now: now)
        syncOrnaments()
        syncLights(now: now)
        syncPopups()
        for b in store.takeBursts(in: screenFrame.insetBy(dx: -10, dy: -10)) { playBurst(b) }
        syncSanta(now: now)
        plowView.sync(layer: fxLayer, screenFrame: screenFrame, now: now) { [unowned self] in self.makeBubble($0, id: nil) }
        updateCursors()
    }

    // MARK: Snowflakes

    private func spawnFlakes(dt: CGFloat) {
        // No snow over a full-screen window: it would only show in the strip next to the camera housing.
        if world.isFullScreen(screenFrame) {
            spawnAcc = 0
            removeFlakes()
            return
        }
        let blizzard = world.isBlizzard
        guard settings.snowEnabled || blizzard else { return }
        var rate = pow(CGFloat(SnowDrive.intensity ?? settings.intensity), 1.3) * 170 * screenFrame.width / 1440
        if blizzard { rate = max(rate, 60) * 3.5 }
        spawnAcc += rate * dt
        let wind = world.windSpeed
        let tint: NSColor? = world.time < AdventEffects.goldUntil ? AdventEffects.gold : nil
        let giant: CGFloat = world.time < AdventEffects.giantUntil ? 2.6 : 1
        while spawnAcc >= 1 {
            spawnAcc -= 1
            guard particles.count < maxParticles else { spawnAcc = 0; break }
            let r = CGFloat.random(in: 0...1)
            let base = (1.5 + pow(r, 2.2) * 5.5) * CGFloat(settings.flakeSize)
            let x = CGFloat.rnd(screenFrame.minX - 150, screenFrame.maxX + 150) - wind * 4
            let fall = (26 + base * 11) * (blizzard ? 1.7 : 1)
            addParticle(pos: CGPoint(x: x, y: screenFrame.maxY + 12), vel: CGVector(dx: wind * 0.5, dy: -fall),
                        size: base * giant, isClump: false, tint: tint)
        }
    }

    /// Emoji rain and shooting stars from the advent calendar.
    private func spawnAdventExtras(dt: CGFloat) {
        let now = world.time
        if now < AdventEffects.rainUntil, !AdventEffects.rainEmojis.isEmpty {
            emojiAcc += 5 * screenFrame.width / 1440 * dt
            while emojiAcc >= 1 {
                emojiAcc -= 1
                let x = CGFloat.rnd(screenFrame.minX + 20, screenFrame.maxX - 20)
                addParticle(pos: CGPoint(x: x, y: screenFrame.maxY + 20), vel: CGVector(dx: world.windSpeed * 0.3, dy: -.rnd(70, 120)),
                            size: 5, isClump: false, emoji: AdventEffects.rainEmojis.randomElement())
            }
        }
        if now < AdventEffects.starsUntil, CGFloat.random(in: 0...1) < dt * 1.3 {
            spawnShootingStar()
        }
    }

    private func spawnShootingStar() {
        let dir: CGFloat = Bool.random() ? 1 : -1
        let start = CGPoint(x: dir > 0 ? .rnd(0, size.width * 0.6) : .rnd(size.width * 0.4, size.width),
                            y: .rnd(size.height * 0.7, size.height * 0.95))
        let star = SKSpriteNode(texture: Tex.sparkle, size: CGSize(width: 28, height: 28))
        star.color = NSColor(red: 1, green: 0.95, blue: 0.7, alpha: 1)
        star.colorBlendFactor = 0.5
        star.position = start
        star.zPosition = 46
        let trail = SKEmitterNode()
        trail.particleTexture = Tex.softDot
        trail.particleBirthRate = 160
        trail.particleLifetime = 0.7
        trail.particleAlpha = 0.9
        trail.particleAlphaSpeed = -1.3
        trail.particleScale = 0.35
        trail.particleScaleSpeed = -0.4
        trail.particleSpeed = 8
        trail.emissionAngleRange = .pi * 2
        trail.particleColor = AdventEffects.gold
        trail.particleColorBlendFactor = 1
        trail.targetNode = fxLayer
        star.addChild(trail)
        fxLayer.addChild(star)
        let move = SKAction.moveBy(x: dir * .rnd(500, 800), y: -.rnd(220, 380), duration: 1.1)
        move.timingMode = .easeIn
        let fade = SKAction.sequence([.wait(forDuration: 0.7), .fadeOut(withDuration: 0.4)])
        star.run(.sequence([.group([move, fade, .rotate(byAngle: 6, duration: 1.1)]), .removeFromParent()]))
    }

    private func addParticle(pos: CGPoint, vel: CGVector, size: CGFloat, isClump: Bool, tint: NSColor? = nil, emoji: String? = nil) {
        guard particles.count < maxParticles + 200 else { return }
        let node: SKSpriteNode
        if let n = pool.popLast() {
            node = n
            node.isHidden = false
        } else {
            node = SKSpriteNode()
            particleLayer.addChild(node)
        }
        if let emoji {
            node.texture = Tex.emoji(emoji)
            node.size = CGSize(width: 26, height: 26)
            node.alpha = 1
            node.colorBlendFactor = 0
        } else {
            let crystal = !isClump && size > 4.6
            node.texture = crystal ? Tex.crystal : Tex.softDot
            let visual = crystal ? size * 2.4 : size * (isClump ? 1.6 : 1.25)
            node.size = CGSize(width: visual, height: visual)
            node.alpha = isClump ? 1 : min(1, 0.7 + size * 0.05)
            node.color = tint ?? .white
            node.colorBlendFactor = tint == nil ? 0 : 0.9
        }
        node.zRotation = .rnd(0, .pi)
        node.position = local(pos)
        let p = Particle(node: node, pos: pos, vel: vel, size: size, isClump: isClump)
        p.isEmoji = emoji != nil
        particles.append(p)
    }

    private func updateParticles(dt: CGFloat, now: TimeInterval) {
        let wind = world.windSpeed
        let mouse = world.mouse
        let mv = world.mouseVel
        let mSpeed = mv.length
        let mouseWind = settings.mouseWind && mSpeed > 80
        let accumulation = CGFloat(settings.accumulation)
        let t = CGFloat(now)
        let decay = exp(-2.5 * dt)
        let minX = screenFrame.minX, maxX = screenFrame.maxX, minY = screenFrame.minY
        let span = screenFrame.width + 440
        // Windows on this screen (front to back) act as obstacles when snow has to stay outside them.
        let obstacles: [CGRect] = settings.outsideWindows
            ? world.windows.lazy.map(\.frame).filter { $0.intersects(self.screenFrame.insetBy(dx: -60, dy: -60)) }
            : []

        var i = 0
        while i < particles.count {
            let p = particles[i]
            if p.isClump {
                p.vel.dy -= 900 * dt
                p.vel.dx += (wind * 0.3 - p.vel.dx) * 0.3 * dt
            } else {
                let target = wind * (0.45 + p.size * 0.08) + sin(t * 0.9 + p.phase) * p.sway
                p.vel.dx += (target - p.vel.dx) * min(1, 2 * dt)
            }
            if mouseWind {
                let d = hypot(p.pos.x - mouse.x, p.pos.y - mouse.y)
                if d < 130 {
                    let f = (1 - d / 130) * 7 * dt
                    p.push.dx += mv.dx * f
                    p.push.dy += mv.dy * f
                }
            }
            p.push.dx *= decay
            p.push.dy *= decay
            if abs(p.push.dx) > 700 { p.push.dx = p.push.dx > 0 ? 700 : -700 }
            if abs(p.push.dy) > 700 { p.push.dy = p.push.dy > 0 ? 700 : -700 }

            let x0 = p.pos.x, y0 = p.pos.y
            let vy = p.vel.dy + p.push.dy * 0.6
            p.pos.x += (p.vel.dx + p.push.dx) * dt
            p.pos.y += vy * dt

            if vy < 0, let (s, _) = world.landing(x: p.pos.x, y0: y0, y1: p.pos.y, screen: screenFrame) {
                if !p.isEmoji { world.addSnow(s, x: p.pos.x, amount: p.size * (p.isClump ? 1.1 : 0.25) * accumulation) }
                recycle(at: i)
                continue
            }
            if !obstacles.isEmpty, !keepOutside(p, from: CGPoint(x: x0, y: y0), obstacles: obstacles) {
                recycle(at: i)
                continue
            }
            if p.pos.y < minY - 20 || (p.isClump && (p.pos.x < minX - 300 || p.pos.x > maxX + 300)) {
                recycle(at: i)
                continue
            }
            if !p.isClump {
                if p.pos.x < minX - 220 { p.pos.x += span } else if p.pos.x > maxX + 220 { p.pos.x -= span }
                if p.size > 4.6 || p.isEmoji { p.node.zRotation += p.spin * dt }
            }
            p.node.position = CGPoint(x: p.pos.x - origin.x, y: p.pos.y - origin.y)
            i += 1
        }
    }

    /// Keeps a particle out of windows: it bounces off a window side or bottom. Returns false when the particle
    /// has to go (it came in from the top without landing, or a window moved over it).
    private func keepOutside(_ p: Particle, from prev: CGPoint, obstacles: [CGRect]) -> Bool {
        guard let f = obstacles.first(where: { $0.contains(p.pos) }) else { return true }
        let gap = p.size * 0.6 + 0.5
        if prev.y >= f.maxY { return false }
        if prev.x <= f.minX {
            p.pos.x = f.minX - gap
            p.vel.dx = -abs(p.vel.dx) * 0.3
            p.push.dx = min(0, p.push.dx)
        } else if prev.x >= f.maxX {
            p.pos.x = f.maxX + gap
            p.vel.dx = abs(p.vel.dx) * 0.3
            p.push.dx = max(0, p.push.dx)
        } else if prev.y <= f.minY {
            p.pos.y = f.minY - gap
            if p.isClump { p.vel.dy = -abs(p.vel.dy) * 0.3 } // flakes keep their constant fall speed
            p.push.dy = min(0, p.push.dy)
        } else {
            return false
        }
        // Pushed back onto another window (two windows touching): let it go.
        return !obstacles.contains { $0.contains(p.pos) }
    }

    /// Removes all falling snow of this screen; the advent calendar's emoji rain stays.
    private func removeFlakes() {
        for i in particles.indices.reversed() where !particles[i].isEmoji { recycle(at: i) }
    }

    private func recycle(at i: Int) {
        let p = particles[i]
        p.node.isHidden = true
        pool.append(p.node)
        particles.swapAt(i, particles.count - 1)
        particles.removeLast()
    }

    // MARK: Snow piles

    private func syncSurfaces(now: TimeInterval) {
        var seen = Set<Int>()
        for (key, s) in world.surfaces {
            let enabled = s.visible && s.active && (s.isGround ? settings.pileOnGround : settings.pileOnWindows)
            let onScreen = s.isGround ? s.isGround(of: screenFrame) :
                (s.frame.minX < screenFrame.maxX && s.frame.maxX > screenFrame.minX &&
                 s.baseY >= screenFrame.minY - 2 && s.baseY <= screenFrame.maxY + 2)
            guard enabled && onScreen else { continue }
            seen.insert(key)
            let r: SurfaceRender
            if let existing = surfaceNodes[key] {
                r = existing
            } else {
                r = SurfaceRender()
                // Fill-only shapes: stroking is tessellated on the CPU and is far too expensive.
                // A light blue copy shifted up by 1.5 pt acts as the contour line.
                r.node.fillColor = .white
                r.node.strokeColor = .clear
                r.node.lineWidth = 0
                r.node.isAntialiased = true
                r.node.zPosition = s.isGround ? 2.1 : 1.1
                r.rim.fillColor = NSColor(red: 0.62, green: 0.76, blue: 0.93, alpha: 1)
                r.rim.strokeColor = .clear
                r.rim.lineWidth = 0
                r.rim.isAntialiased = true
                r.rim.zPosition = s.isGround ? 2 : 1
                snowLayer.addChild(r.rim)
                snowLayer.addChild(r.node)
                surfaceNodes[key] = r
            }
            r.node.isHidden = false
            r.rim.isHidden = false
            r.node.position = CGPoint(x: s.frame.minX - origin.x, y: s.baseY - origin.y)
            r.rim.position = CGPoint(x: r.node.position.x, y: r.node.position.y + 1.5)
            let interval = world.shovelActive || PlowController.shared.isDriving ? 0.03 : 0.1
            if r.spanVersion != s.spanVersion || (r.version != s.version && now - r.lastBuild > interval) {
                let path = buildPath(s)
                r.node.path = path
                r.rim.path = path
                r.version = s.version
                r.spanVersion = s.spanVersion
                r.lastBuild = now
            }
        }
        for (key, r) in surfaceNodes where !seen.contains(key) {
            if world.surfaces[key] == nil {
                r.node.removeFromParent()
                r.rim.removeFromParent()
                surfaceNodes[key] = nil
            } else {
                r.node.isHidden = true
                r.rim.isHidden = true
            }
        }
    }

    private func buildPath(_ s: Surface) -> CGPath {
        let path = CGMutablePath()
        let h = s.heights
        let n = h.count
        let w = Surface.colW
        let spans = s.isGround ? [0...s.frame.width] : s.spans
        for span in spans {
            let i0 = max(0, Int(span.lowerBound / w))
            let i1 = min(n - 1, Int(span.upperBound / w) - 1)
            guard i0 <= i1 else { continue }
            var runStart: Int?
            var i = i0
            while i <= i1 + 1 {
                let on = i <= i1 && h[i] > 0.35
                if on && runStart == nil { runStart = i }
                if !on, let a = runStart {
                    let b = i - 1
                    let xa = max(span.lowerBound, CGFloat(a) * w)
                    let xb = min(span.upperBound, CGFloat(b + 1) * w)
                    // The bottom follows the window's top edge, which curves down at rounded corners.
                    let ea = -s.edgeDrop(atRel: xa), eb = -s.edgeDrop(atRel: xb)
                    path.move(to: CGPoint(x: xa, y: ea - 0.5))
                    path.addLine(to: CGPoint(x: xa, y: ea + h[a] * 0.5))
                    var k = a
                    while k <= b {
                        path.addLine(to: CGPoint(x: (CGFloat(k) + 0.5) * w, y: s.edgeY(column: k) + h[k]))
                        k += 2
                    }
                    path.addLine(to: CGPoint(x: (CGFloat(b) + 0.5) * w, y: s.edgeY(column: b) + h[b]))
                    path.addLine(to: CGPoint(x: xb, y: eb + h[b] * 0.5))
                    path.addLine(to: CGPoint(x: xb, y: eb - 0.5))
                    if s.corner > 0 {
                        // Walk back along the curved edge; the straight middle part needs no points.
                        let r = min(s.corner, s.frame.width / 2)
                        var x = xb - 1
                        while x > xa {
                            if x <= r || x >= s.frame.width - r {
                                path.addLine(to: CGPoint(x: x, y: -s.edgeDrop(atRel: x) - 0.5))
                                x -= 1
                            } else {
                                x = r
                            }
                        }
                    }
                    path.closeSubpath()
                    runStart = nil
                }
                i += 1
            }
        }
        return path
    }

    // MARK: Decorations

    private func syncOrnaments() {
        let area = screenFrame.insetBy(dx: -120, dy: -120)
        var seen = Set<UUID>()
        let mouse = world.mouse
        for o in store.ornaments where area.contains(o.pos) {
            seen.insert(o.id)
            let r = ornamentNodes[o.id] ?? makeOrnament(o)
            r.root.position = local(o.pos)
            r.root.isHidden = !o.visible
            r.root.zRotation = o.angle + o.tilt
            if let ttl = o.ttl {
                let left = ttl - o.age
                r.root.alpha = min(1, max(0, left / 1.5))
            }
            if !r.pupils.isEmpty {
                for (k, eye) in r.eyes.enumerated() {
                    let ep = CGPoint(x: o.pos.x + eye.position.x, y: o.pos.y + eye.position.y)
                    let d = max(1, ep.distance(to: mouse))
                    r.pupils[k].position = CGPoint(x: (mouse.x - ep.x) / d * 1.3, y: (mouse.y - ep.y) / d * 1.3)
                }
            }
        }
        for (id, r) in ornamentNodes where !seen.contains(id) {
            r.root.removeFromParent()
            ornamentNodes[id] = nil
        }
    }

    private func makeOrnament(_ o: Ornament) -> OrnamentRender {
        let r = OrnamentRender()
        switch o.kind {
        case .bauble(let c):
            let thread = SKShapeNode()
            let p = CGMutablePath()
            p.move(to: .zero)
            p.addLine(to: CGPoint(x: 0, y: -20))
            thread.path = p
            thread.strokeColor = NSColor(red: 0.85, green: 0.72, blue: 0.35, alpha: 1)
            thread.lineWidth = 1
            r.root.addChild(thread)
            let ball = SKSpriteNode(texture: Tex.bauble(c), size: CGSize(width: 30, height: 36))
            ball.anchorPoint = CGPoint(x: 0.5, y: 1)
            ball.position = CGPoint(x: 0, y: -18)
            r.root.addChild(ball)
        case .sticker(let e):
            let thread = SKShapeNode()
            let p = CGMutablePath()
            p.move(to: .zero)
            p.addLine(to: CGPoint(x: 0, y: -8))
            thread.path = p
            thread.strokeColor = NSColor(white: 0.6, alpha: 0.9)
            thread.lineWidth = 1
            r.root.addChild(thread)
            let s = SKSpriteNode(texture: Tex.emoji(e), size: CGSize(width: 42, height: 42))
            s.anchorPoint = CGPoint(x: 0.5, y: 1)
            s.position = CGPoint(x: 0, y: -4)
            r.root.addChild(s)
        case .hat:
            let s = SKSpriteNode(texture: Tex.santaHat, size: CGSize(width: 58, height: 50))
            s.anchorPoint = CGPoint(x: 0.5, y: 0.12)
            r.root.addChild(s)
        case .snowman:
            let s = SKSpriteNode(texture: Tex.snowmanBody, size: CGSize(width: 64, height: 90))
            s.anchorPoint = CGPoint(x: 0.5, y: 0)
            r.root.addChild(s)
            for ex in [-3.8, 3.8] as [CGFloat] {
                let eye = SKShapeNode(circleOfRadius: 2.6)
                eye.fillColor = .white
                eye.strokeColor = NSColor(white: 0.2, alpha: 1)
                eye.lineWidth = 0.6
                eye.position = CGPoint(x: ex, y: 68.5)
                let pupil = SKShapeNode(circleOfRadius: 1.35)
                pupil.fillColor = .black
                pupil.strokeColor = .clear
                eye.addChild(pupil)
                r.root.addChild(eye)
                r.eyes.append(eye)
                r.pupils.append(pupil)
            }
        case .gift:
            let s = SKSpriteNode(texture: Tex.emoji("🎁"), size: CGSize(width: 34, height: 34))
            s.anchorPoint = CGPoint(x: 0.5, y: 0.08)
            r.root.addChild(s)
        case .splat:
            let s = SKSpriteNode(texture: Tex.splat, size: CGSize(width: 66, height: 66))
            r.root.addChild(s)
        case .debris(let c):
            let colors = settings.lightPalette.colors
            let s = SKSpriteNode(texture: Tex.bulb, size: CGSize(width: 8, height: 13))
            s.color = colors[abs(c) % colors.count]
            s.colorBlendFactor = 1
            r.root.addChild(s)
        }
        decoLayer.addChild(r.root)
        ornamentNodes[o.id] = r
        return r
    }

    // MARK: Lights

    private func syncLights(now: TimeInterval) {
        var seen = Set<UUID>()
        let colors = settings.lightPalette.colors
        let mode = world.time < AdventEffects.discoUntil ? .disco : settings.lightMode
        let bright = CGFloat(settings.lightBrightness)
        let t = CGFloat(now) * (0.3 + CGFloat(settings.lightSpeed) * 2.4)
        for l in store.lights {
            let minX = min(l.pa.x, l.pb.x) - 30, maxX = max(l.pa.x, l.pb.x) + 30
            let minY = min(l.pa.y, l.pb.y) - l.sag - 40, maxY = max(l.pa.y, l.pb.y) + 30
            guard CGRect(x: minX, y: minY, width: maxX - minX, height: maxY - minY).intersects(screenFrame) else { continue }
            seen.insert(l.id)
            let r = lightNodes[l.id] ?? makeLights(l)
            r.root.isHidden = !l.visible
            guard l.visible else { continue }

            let path = CGMutablePath()
            for k in 0...32 {
                let p = local(l.point(at: CGFloat(k) / 32))
                if k == 0 { path.move(to: p) } else { path.addLine(to: p) }
            }
            r.wire.path = path

            let n = r.bulbs.count
            let blackout = mode == .broken && fract(t * 0.05 + CGFloat(l.seed) * 0.013) > 0.93
            for i in 0..<n {
                let tt = (CGFloat(i) + 0.5) / CGFloat(n)
                let p = local(l.point(at: tt))
                let ang = l.tangentAngle(at: tt) + (i % 2 == 0 ? 0.22 : -0.22)
                let bulb = r.bulbs[i]
                bulb.position = p
                bulb.zRotation = ang
                var color = colors[(i + l.seed) % colors.count]
                var b: CGFloat
                let fi = CGFloat(i)
                switch mode {
                case .steady:
                    b = 0.95 + 0.05 * sin(t * 7 + fi)
                case .twinkle:
                    let k = 0.6 + fract(sin(fi * 12.9898 + CGFloat(l.seed)) * 43758.5453) * 1.1
                    b = 0.3 + 0.7 * max(0, sin(t * 2.4 * k + fi * 1.7))
                case .chase:
                    let x = fract(fi / 3 - t * 0.9)
                    b = x < 0.34 ? 1 : 0.12
                case .pulse:
                    b = 0.2 + 0.8 * (0.5 + 0.5 * sin(t * 2))
                case .disco:
                    color = NSColor(hue: fract(t * 0.3 + fi * 0.13), saturation: 0.9, brightness: 1, alpha: 1)
                    b = sin(t * 9 + fi * 2.3) > -0.2 ? 1 : 0.2
                case .broken:
                    if i == l.seed % n {
                        b = sin(t * 47 + sin(t * 13) * 5) > 0.3 ? 1 : 0.05
                    } else {
                        b = 0.92
                    }
                    if blackout { b = sin(t * 60) > 0.6 ? 0.5 : 0.04 }
                }
                bulb.color = color.blended(withFraction: (1 - b) * 0.75, of: .black) ?? color
                let glow = r.glows[i]
                glow.position = CGPoint(x: p.x + sin(ang) * 9, y: p.y - cos(ang) * 9)
                glow.color = color
                glow.alpha = b * bright * 0.85
            }
        }
        for (id, r) in lightNodes where !seen.contains(id) {
            r.root.removeFromParent()
            lightNodes[id] = nil
        }
    }

    private func makeLights(_ l: LightString) -> LightRender {
        let r = LightRender()
        r.wire.strokeColor = NSColor(red: 0.1, green: 0.28, blue: 0.14, alpha: 1)
        r.wire.lineWidth = 2
        r.wire.isAntialiased = true
        r.root.addChild(r.wire)
        for _ in 0..<l.bulbCount {
            let glow = SKSpriteNode(texture: Tex.glow, size: CGSize(width: 40, height: 40))
            glow.colorBlendFactor = 1
            glow.zPosition = 1
            r.root.addChild(glow)
            r.glows.append(glow)
            let bulb = SKSpriteNode(texture: Tex.bulb, size: CGSize(width: 9, height: 15))
            bulb.anchorPoint = CGPoint(x: 0.5, y: 1)
            bulb.colorBlendFactor = 1
            bulb.zPosition = 2
            r.root.addChild(bulb)
            r.bulbs.append(bulb)
        }
        lightLayer.addChild(r.root)
        lightNodes[l.id] = r
        return r
    }

    private func fract(_ x: CGFloat) -> CGFloat { x - floor(x) }

    // MARK: Popups and bursts

    private func syncPopups() {
        var seen = Set<UUID>()
        for p in store.popups where screenFrame.insetBy(dx: -200, dy: -100).contains(p.pos) {
            seen.insert(p.id)
            let node = popupNodes[p.id] ?? makeBubble(p.text, id: p.id)
            node.position = local(CGPoint(x: p.pos.x, y: p.pos.y + min(1, p.age) * 16))
            let fadeIn = min(1, p.age * 4)
            let fadeOut = min(1, max(0, (p.ttl - p.age) / 0.6))
            node.alpha = fadeIn * fadeOut
            node.setScale(0.8 + 0.2 * min(1, p.age * 5))
        }
        for (id, n) in popupNodes where !seen.contains(id) {
            n.removeFromParent()
            popupNodes[id] = nil
        }
    }

    private func makeBubble(_ text: String, id: UUID?) -> SKNode {
        let root = SKNode()
        root.zPosition = 60
        let label = SKLabelNode(text: text)
        label.fontName = NSFont.systemFont(ofSize: 15, weight: .bold).fontName
        label.fontSize = 15
        label.fontColor = NSColor(red: 0.55, green: 0.05, blue: 0.1, alpha: 1)
        label.verticalAlignmentMode = .center
        label.horizontalAlignmentMode = .center
        let w = label.frame.width + 26, h: CGFloat = 34
        let bg = SKShapeNode(rect: CGRect(x: -w / 2, y: -h / 2, width: w, height: h), cornerRadius: 14)
        bg.fillColor = NSColor(white: 1, alpha: 0.96)
        bg.strokeColor = NSColor(red: 0.8, green: 0.1, blue: 0.15, alpha: 1)
        bg.lineWidth = 2
        let tail = SKShapeNode()
        let tp = CGMutablePath()
        tp.move(to: CGPoint(x: -8, y: -h / 2 + 1))
        tp.addLine(to: CGPoint(x: 0, y: -h / 2 - 10))
        tp.addLine(to: CGPoint(x: 8, y: -h / 2 + 1))
        tail.path = tp
        tail.fillColor = bg.fillColor
        tail.strokeColor = .clear
        root.addChild(bg)
        root.addChild(tail)
        root.addChild(label)
        fxLayer.addChild(root)
        if let id { popupNodes[id] = root }
        return root
    }

    private func playBurst(_ b: Burst) {
        let p = local(b.pos)
        for _ in 0..<b.count {
            let s: SKSpriteNode
            switch b.kind {
            case .confetti:
                s = SKSpriteNode(color: [NSColor.systemRed, .systemYellow, .systemGreen, .systemBlue, .systemPink, .white].randomElement()!,
                                 size: CGSize(width: .rnd(4, 8), height: .rnd(3, 6)))
            case .snow:
                s = SKSpriteNode(texture: Tex.softDot, size: CGSize(width: .rnd(4, 9), height: 0))
                s.size.height = s.size.width
            case .sparkle:
                s = SKSpriteNode(texture: Tex.sparkle, size: CGSize(width: 14, height: 14))
                s.color = NSColor(red: 1, green: 0.88, blue: 0.4, alpha: 1)
                s.colorBlendFactor = 0.8
            }
            s.position = p
            fxLayer.addChild(s)
            let a = CGFloat.rnd(0, 2 * .pi)
            let speed: CGFloat = b.kind == .sparkle ? .rnd(20, 70) : .rnd(60, 220)
            let dx = cos(a) * speed, dy = sin(a) * speed + (b.kind == .confetti ? 80 : 0)
            let dur = TimeInterval.random(in: 0.6...1.3)
            let fall: CGFloat = b.kind == .sparkle ? 0 : -140
            let move = SKAction.moveBy(x: dx, y: dy + fall, duration: dur)
            move.timingMode = .easeOut
            s.run(.sequence([.group([move, .fadeOut(withDuration: dur), .rotate(byAngle: .rnd(-6, 6), duration: dur)]), .removeFromParent()]))
        }
    }

    // MARK: Santa

    private func syncSanta(now: TimeInterval) {
        let santa = SantaController.shared
        guard santa.isFlying, screenFrame.insetBy(dx: -400, dy: -200).contains(santa.position),
              let flight = santa.flight else {
            if let n = santaNode {
                n.removeFromParent()
                santaNode = nil
                santaBubble = nil
                santaBubbleText = nil
            }
            return
        }
        if santaNode == nil { buildSanta(dir: flight.dir) }
        guard let node = santaNode else { return }
        node.position = local(santa.position)
        let t = CGFloat(now)
        for (i, r) in reindeer.enumerated() {
            r.position.y = 4 * sin(t * 8 + CGFloat(i) * 1.3)
            r.zRotation = 0.08 * sin(t * 8 + CGFloat(i))
        }
        rudolphNose?.alpha = 0.6 + 0.4 * sin(t * 6)
        if santa.bubble != santaBubbleText {
            santaBubble?.removeFromParent()
            santaBubble = nil
            santaBubbleText = santa.bubble
            if let text = santa.bubble {
                let b = makeBubble(text, id: nil)
                b.removeFromParent()
                b.position = CGPoint(x: 0, y: 70)
                node.addChild(b)
                santaBubble = b
            }
        }
    }

    private func buildSanta(dir: CGFloat) {
        let node = SKNode()
        node.zPosition = 45
        let group = SKNode()
        group.xScale = dir > 0 ? -1 : 1 // artwork faces left
        node.addChild(group)

        let harness = SKShapeNode()
        let hp = CGMutablePath()
        hp.move(to: CGPoint(x: -150, y: -4))
        hp.addQuadCurve(to: CGPoint(x: -24, y: -6), control: CGPoint(x: -90, y: -18))
        harness.path = hp
        harness.strokeColor = NSColor(red: 0.5, green: 0.3, blue: 0.1, alpha: 1)
        harness.lineWidth = 2
        group.addChild(harness)

        reindeer = []
        for (i, x) in [-160.0, -100.0].enumerated() {
            let holder = SKNode()
            let deer = SKSpriteNode(texture: Tex.emoji("🦌"), size: CGSize(width: 50, height: 50))
            deer.position = CGPoint(x: x, y: 0)
            holder.addChild(deer)
            if i == 0 {
                let nose = SKShapeNode(circleOfRadius: 4)
                nose.fillColor = .systemRed
                nose.strokeColor = .clear
                nose.glowWidth = 4
                nose.position = CGPoint(x: x - 22, y: 6)
                holder.addChild(nose)
                rudolphNose = nose
            }
            group.addChild(holder)
            reindeer.append(holder)
        }
        let santa = SKSpriteNode(texture: Tex.emoji("🎅"), size: CGSize(width: 42, height: 42))
        santa.position = CGPoint(x: 4, y: 10)
        group.addChild(santa)
        let gift = SKSpriteNode(texture: Tex.emoji("🎁"), size: CGSize(width: 26, height: 26))
        gift.position = CGPoint(x: 28, y: 4)
        group.addChild(gift)
        let sleigh = SKSpriteNode(texture: Tex.emoji("🛷"), size: CGSize(width: 64, height: 64))
        sleigh.position = CGPoint(x: 6, y: -14)
        sleigh.xScale = -1
        group.addChild(sleigh)

        let trail = SKEmitterNode()
        trail.particleTexture = Tex.sparkle
        trail.particleBirthRate = 70
        trail.particleLifetime = 1.4
        trail.particleLifetimeRange = 0.6
        trail.particleSpeed = 20
        trail.particleSpeedRange = 20
        trail.emissionAngleRange = .pi * 2
        trail.particleAlpha = 0.95
        trail.particleAlphaSpeed = -0.65
        trail.particleScale = 0.55
        trail.particleScaleRange = 0.3
        trail.particleScaleSpeed = -0.3
        trail.particleColor = NSColor(red: 1, green: 0.85, blue: 0.35, alpha: 1)
        trail.particleColorBlendFactor = 1
        trail.yAcceleration = -20
        trail.position = CGPoint(x: 40, y: -10)
        trail.targetNode = fxLayer
        group.addChild(trail)

        fxLayer.addChild(node)
        santaNode = node
        santaGroup = group
    }

    // MARK: Cursor helpers

    private func updateCursors() {
        let m = world.mouse
        let inside = screenFrame.contains(m)
        let lp = local(m)
        shovelCursor.isHidden = !(world.shovelActive && inside)
        if !shovelCursor.isHidden {
            shovelCursor.position = CGPoint(x: lp.x - 6, y: lp.y - 26)
            shovelCursor.zRotation = max(-0.6, min(0.6, -world.mouseVel.dx * 0.0004)) + 0.3
        }
        let state = AppState.shared
        if state.decoMode && inside && state.tool != .shovel {
            ghost.isHidden = false
            ghost.position = CGPoint(x: lp.x + 22, y: lp.y - 22)
            switch state.tool {
            case .bauble:
                ghost.texture = Tex.bauble(state.baubleColor)
                ghost.size = CGSize(width: 24, height: 29)
            case .sticker:
                ghost.texture = Tex.emoji(state.sticker)
                ghost.size = CGSize(width: 28, height: 28)
            case .hat:
                ghost.texture = Tex.santaHat
                ghost.size = CGSize(width: 32, height: 28)
            default:
                ghost.texture = Tex.emoji(state.tool.icon)
                ghost.size = CGSize(width: 26, height: 26)
            }
        } else {
            ghost.isHidden = true
        }
        if let drag = lightDrag {
            let path = CGMutablePath()
            path.move(to: local(drag.point))
            let mid = CGPoint(x: (drag.point.x + m.x) / 2, y: min(drag.point.y, m.y) - drag.point.distance(to: m) * 0.12)
            path.addQuadCurve(to: lp, control: local(mid))
            lightPreview.path = path
            lightPreview.isHidden = false
        } else {
            lightPreview.isHidden = true
        }
    }

    // MARK: Mouse (decoration mode only)

    /// The scene is drawn by SKRenderer without an SKView, so `event.location(in:)` has no view to
    /// convert through; the overlay window covers its screen, so the window gives global coordinates.
    private func globalPoint(_ event: NSEvent) -> CGPoint {
        guard let window = event.window else { return NSEvent.mouseLocation }
        return window.convertPoint(toScreen: event.locationInWindow)
    }

    override func mouseDown(with event: NSEvent) {
        let p = globalPoint(event)
        let state = AppState.shared
        if state.tool != .eraser, let g = store.gift(near: p) {
            store.openGift(g)
            return
        }
        switch state.tool {
        case .bauble: store.place(.bauble(state.baubleColor), at: p)
        case .sticker: store.place(.sticker(state.sticker), at: p)
        case .hat: store.place(.hat, at: p)
        case .snowman: store.place(.snowman, at: p)
        case .lights: lightDrag = (store.anchor(at: p, snapTop: false), p)
        case .snowball: throwSnowball(at: p)
        case .shovel: world.decoShovel = true
        case .eraser: store.erase(near: p)
        }
    }

    override func mouseDragged(with event: NSEvent) {}

    override func mouseUp(with event: NSEvent) {
        let p = globalPoint(event)
        world.decoShovel = false
        if let drag = lightDrag {
            lightDrag = nil
            if drag.point.distance(to: p) > 30 {
                store.addLights(from: drag.anchor, drag.point, to: store.anchor(at: p, snapTop: false), p)
            }
        }
    }

    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 { AppState.shared.decoMode = false }
    }

    private func throwSnowball(at target: CGPoint) {
        let tp = local(target)
        let start = CGPoint(x: max(0, min(size.width, tp.x + .rnd(-260, 260))), y: -80)
        let ball = SKSpriteNode(texture: Tex.snowball, size: CGSize(width: 26, height: 26))
        ball.position = start
        ball.setScale(3.4)
        ball.zPosition = 55
        fxLayer.addChild(ball)
        let path = CGMutablePath()
        path.move(to: start)
        path.addQuadCurve(to: tp, control: CGPoint(x: (start.x + tp.x) / 2, y: max(start.y, tp.y) + 180))
        let dur: TimeInterval = 0.5
        let fly = SKAction.group([
            .follow(path, asOffset: false, orientToPath: false, duration: dur),
            .scale(to: 1, duration: dur),
            .rotate(byAngle: 4, duration: dur),
        ])
        ball.run(.sequence([fly, .removeFromParent()])) {
            DecorationStore.shared.addSplat(at: target)
        }
    }
}

extension Tex {
    static var snowball: SKTexture {
        make("snowball", size: CGSize(width: 32, height: 32)) { ctx, s in
            ctx.saveGState()
            ctx.addEllipse(in: CGRect(x: 1, y: 1, width: 30, height: 30))
            ctx.clip()
            let colors = [NSColor.white.cgColor, NSColor.white.cgColor, NSColor(red: 0.7, green: 0.8, blue: 0.95, alpha: 1).cgColor] as CFArray
            if let g = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 0.5, 1]) {
                ctx.drawRadialGradient(g, startCenter: CGPoint(x: 11, y: 21), startRadius: 0, endCenter: CGPoint(x: 16, y: 16), endRadius: 16, options: [])
            }
            ctx.restoreGState()
        }
    }
}
