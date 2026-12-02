import AppKit
import SpriteKit

// MARK: - Snowplow model

/// A municipal snowplow that drives along the bottom of a screen now and then and clears the ground snow.
/// The blade scrapes the ground clean and pushes most of the snow ahead as a growing berm, which leaves
/// the screen together with the truck; the rest is thrown up as spray.
@MainActor
final class PlowController {
    static let shared = PlowController()

    struct Run {
        var start: TimeInterval
        var screen: CGRect
        var dir: CGFloat
        var line: String
        var driver: String
        var bubbleAt: TimeInterval
    }

    /// Distance from the blade tip to the rear bumper, in points.
    static let length: CGFloat = 170
    private static let baseSpeed: CGFloat = 170
    private static let drivers = ["⛄️", "🎅", "🧝", "🐧", "🦌", "🤶"]

    private(set) var run: Run?
    /// Global x of the blade tip.
    private(set) var front: CGFloat = 0
    /// Distance driven in this run, used to turn the wheels.
    private(set) var distance: CGFloat = 0
    private(set) var bubble: String?
    private var spray: CGFloat = 0
    private var nextRun: TimeInterval = 0
    private var lastFrequency: SantaFrequency?

    static var lines: [String] { L(list: wwPlowLines) }

    var isDriving: Bool { run != nil }

    func tick(dt: CGFloat) {
        let world = SnowWorld.shared
        let now = world.time
        let freq = AppSettings.shared.plow
        if freq != lastFrequency {
            lastFrequency = freq
            schedule(now: now)
        }
        if run == nil, nextRun > 0, now >= nextRun { autoStart(now: now) }
        guard let r = run else { return }

        let ground = groundSurface(for: r.screen)
        // A big berm in front of the blade slows the truck down a little.
        var speed = Self.baseSpeed
        if let g = ground {
            let load = g.height(atGlobalX: front + r.dir * 6) / max(1, world.maxPile * 1.4)
            speed *= 1 - 0.35 * min(1, load)
        }
        front += r.dir * speed * dt
        distance += speed * dt
        if let g = ground { scrape(g, run: r, speed: speed) }

        let t = now - r.start
        bubble = (t > r.bubbleAt && t < r.bubbleAt + 3) ? r.line : nil
        let rear = front - r.dir * Self.length
        let gone = r.dir > 0 ? rear > r.screen.maxX + 40 : rear < r.screen.minX - 40
        if gone || t > 90 {
            run = nil
            bubble = nil
            schedule(now: now)
        }
    }

    func callNow() {
        let world = SnowWorld.shared
        let screen = world.screenFrame(containing: world.mouse) ?? NSScreen.main?.frame ?? .zero
        start(on: screen)
    }

    func start(on screen: CGRect) {
        guard screen.width > 0, run == nil else { return }
        let dir: CGFloat = Bool.random() ? 1 : -1
        front = dir > 0 ? screen.minX - 10 : screen.maxX + 10
        distance = 0
        spray = 0
        run = Run(start: SnowWorld.shared.time, screen: screen, dir: dir,
                  line: Self.lines.randomElement() ?? "🚨",
                  driver: Self.drivers.randomElement() ?? "⛄️",
                  bubbleAt: TimeInterval((Self.length + screen.width * 0.2) / Self.baseSpeed))
        if AppSettings.shared.sounds { Sound.speak(L("speech.plow")) }
    }

    private func schedule(now: TimeInterval) {
        if let mean = AppSettings.shared.plow.meanInterval {
            nextRun = now + mean * Double.random(in: 0.5...1.5)
        } else {
            nextRun = 0
        }
    }

    /// Random visits only happen when a screen has a noticeable amount of ground snow.
    private func autoStart(now: TimeInterval) {
        let world = SnowWorld.shared
        guard AppSettings.shared.pileOnGround else {
            schedule(now: now)
            return
        }
        let grounds = world.surfaces.values.filter { $0.isGround && $0.visible && $0.active }
        let best = grounds.max { Self.average($0) < Self.average($1) }
        guard let g = best, Self.average(g) > 2.5,
              let screen = NSScreen.screens.first(where: { g.isGround(of: $0.frame) })?.frame else {
            nextRun = now + .random(in: 45...90)
            return
        }
        start(on: screen)
    }

    private static func average(_ s: Surface) -> CGFloat {
        s.heights.reduce(0, +) / CGFloat(max(1, s.heights.count))
    }

    private func groundSurface(for screen: CGRect) -> Surface? {
        SnowWorld.shared.surfaces.values.first { $0.isGround(of: screen) && $0.visible }
    }

    private func scrape(_ s: Surface, run r: Run, speed: CGFloat) {
        let world = SnowWorld.shared
        let w = Surface.colW
        let n = s.heights.count
        let index = { (x: CGFloat) in Int(floor((x - s.frame.minX) / w)) }

        // Columns under the blade (and a bit behind it, against sliding snow) are scraped clean.
        let behind: CGFloat = 24
        let a = index(r.dir > 0 ? front - behind : front)
        let b = index(r.dir > 0 ? front : front + behind)
        let i0 = max(0, a), i1 = min(n - 1, b)
        var taken: CGFloat = 0
        if i0 <= i1 {
            for i in i0...i1 {
                taken += s.heights[i]
                s.heights[i] = 0
            }
        }
        guard taken > 0.01 else { return }

        // Push most of it ahead as a berm; anything over the cap and a small share fly off as spray.
        let cap = world.maxPile * 1.4
        var ahead = taken * 0.88
        spray += taken - ahead
        let tip = index(front)
        let weights: [CGFloat] = [0.3, 0.25, 0.2, 0.15, 0.1]
        for (k, wgt) in weights.enumerated() {
            let j = tip + Int(r.dir) * k // starts right at the blade so the berm touches it
            guard j >= 0, j < n else { continue } // pushed off the screen edge: gone
            let add = ahead * wgt
            let room = max(0, cap - s.heights[j])
            s.heights[j] += min(room, add)
            spray += max(0, add - room)
        }
        ahead = 0

        // Spray is faster than the truck so it lands ahead of the blade, not on the cleared ground.
        var budget = 2
        while spray > 3 && budget > 0 {
            let size = min(6, 2 + spray * 0.15)
            world.emit(Clump(pos: CGPoint(x: front + r.dir * 4, y: s.baseY + s.height(atGlobalX: front + r.dir * 6) + 6),
                             vel: CGVector(dx: r.dir * (speed + .rnd(50, 220)), dy: .rnd(180, 400)),
                             size: size))
            spray -= size * 1.5
            budget -= 1
        }
        s.active = true
        s.version += 1
    }
}

// MARK: - Snowplow rendering

/// Draws the plow on one overlay scene.
@MainActor
final class PlowView {
    private var root: SKNode?
    private var chassis: SKNode?
    private var wheels: [SKSpriteNode] = []
    private var beaconGlow: SKSpriteNode?
    private var bubble: SKNode?
    private var bubbleText: String?
    private var runStart: TimeInterval = -1

    func sync(layer: SKNode, screenFrame: CGRect, now: TimeInterval, makeBubble: (String) -> SKNode) {
        let plow = PlowController.shared
        guard let run = plow.run, run.screen.equalTo(screenFrame) else {
            tearDown()
            return
        }
        if root == nil || runStart != run.start {
            tearDown()
            build(in: layer, run: run)
        }
        guard let root else { return }
        root.position = CGPoint(x: plow.front - screenFrame.minX, y: 0)
        let t = CGFloat(now)
        chassis?.position.y = 0.7 * sin(t * 15)
        for w in wheels { w.zRotation = -plow.distance / 13 }
        if let g = beaconGlow {
            // Rotating beacon: a short bright flash twice per second.
            g.alpha = pow(max(0, sin(t * 12)), 3)
        }
        if plow.bubble != bubbleText {
            bubble?.removeFromParent()
            bubble = nil
            bubbleText = plow.bubble
            if let text = plow.bubble {
                let b = makeBubble(text)
                b.removeFromParent()
                b.position = CGPoint(x: -run.dir * PlowController.length * 0.5, y: 118)
                root.addChild(b)
                bubble = b
            }
        }
    }

    private func tearDown() {
        root?.removeFromParent()
        root = nil
        chassis = nil
        wheels = []
        beaconGlow = nil
        bubble = nil
        bubbleText = nil
        runStart = -1
    }

    private func build(in layer: SKNode, run: PlowController.Run) {
        let root = SKNode()
        root.zPosition = 44
        let group = SKNode()
        group.xScale = run.dir > 0 ? 1 : -1 // artwork faces right
        root.addChild(group)

        let chassis = SKNode()
        group.addChild(chassis)

        let body = SKSpriteNode(texture: Tex.plowTruck, size: CGSize(width: 170, height: 86))
        body.anchorPoint = CGPoint(x: 1, y: 0)
        chassis.addChild(body)

        let driver = SKSpriteNode(texture: Tex.emoji(run.driver), size: CGSize(width: 22, height: 22))
        driver.position = CGPoint(x: -46, y: 58)
        driver.zPosition = 1
        chassis.addChild(driver)

        let glow = SKSpriteNode(texture: Tex.glow, size: CGSize(width: 70, height: 70))
        glow.color = NSColor(red: 1, green: 0.6, blue: 0.05, alpha: 1)
        glow.colorBlendFactor = 1
        glow.position = CGPoint(x: -50, y: 81)
        glow.zPosition = 3
        chassis.addChild(glow)

        wheels = [42, 112].map { x in
            let wheel = SKSpriteNode(texture: Tex.plowWheel, size: CGSize(width: 26, height: 26))
            wheel.position = CGPoint(x: x - 170, y: 13)
            wheel.zPosition = 2
            group.addChild(wheel)
            return wheel
        }

        let exhaust = SKEmitterNode()
        exhaust.particleTexture = Tex.softDot
        exhaust.particleBirthRate = 14
        exhaust.particleLifetime = 1.6
        exhaust.particleSpeed = 30
        exhaust.particleSpeedRange = 10
        exhaust.emissionAngle = .pi / 2
        exhaust.emissionAngleRange = 0.5
        exhaust.particleAlpha = 0.35
        exhaust.particleAlphaSpeed = -0.22
        exhaust.particleScale = 0.6
        exhaust.particleScaleSpeed = 1.2
        exhaust.particleColor = NSColor(white: 0.55, alpha: 1)
        exhaust.particleColorBlendFactor = 1
        exhaust.position = CGPoint(x: -72, y: 86)
        exhaust.targetNode = layer
        chassis.addChild(exhaust)

        // Salt spreader at the back.
        let salt = SKEmitterNode()
        salt.particleTexture = Tex.softDot
        salt.particleBirthRate = 45
        salt.particleLifetime = 0.8
        salt.particleSpeed = 90
        salt.particleSpeedRange = 40
        salt.emissionAngle = .pi * 1.15
        salt.emissionAngleRange = 0.6
        salt.yAcceleration = -260
        salt.particleAlpha = 0.9
        salt.particleScale = 0.22
        salt.particleScaleRange = 0.1
        salt.particleColor = NSColor(white: 0.92, alpha: 1)
        salt.particleColorBlendFactor = 1
        salt.position = CGPoint(x: -164, y: 22)
        salt.targetNode = layer
        chassis.addChild(salt)

        layer.addChild(root)
        self.root = root
        self.chassis = chassis
        beaconGlow = glow
        runStart = run.start
    }
}

// MARK: - Snowplow textures

extension Tex {
    /// Truck facing right, blade tip at the right edge, wheels left out (separate sprites at x 42 and 112).
    static var plowTruck: SKTexture {
        make("plowTruck", size: CGSize(width: 170, height: 86)) { ctx, _ in
            let orange = NSColor(red: 0.97, green: 0.53, blue: 0.07, alpha: 1)
            let darkOrange = NSColor(red: 0.78, green: 0.36, blue: 0.03, alpha: 1)
            let steel = NSColor(white: 0.22, alpha: 1)
            let outline = NSColor(red: 0.28, green: 0.13, blue: 0.03, alpha: 1)
            ctx.setLineJoin(.round)

            func fill(_ path: CGPath, _ color: NSColor, stroke: Bool = true) {
                ctx.addPath(path)
                ctx.setFillColor(color.cgColor)
                ctx.fillPath()
                if stroke {
                    ctx.addPath(path)
                    ctx.setStrokeColor(outline.cgColor)
                    ctx.setLineWidth(1.2)
                    ctx.strokePath()
                }
            }
            func rect(_ r: CGRect, _ radius: CGFloat = 0) -> CGPath {
                CGPath(roundedRect: r, cornerWidth: radius, cornerHeight: radius, transform: nil)
            }

            // Frame, push arms and rear bumper.
            fill(rect(CGRect(x: 14, y: 13, width: 134, height: 9), 2), steel, stroke: false)
            fill(rect(CGRect(x: 138, y: 14, width: 16, height: 5), 1), steel, stroke: false)
            fill(rect(CGRect(x: 138, y: 27, width: 14, height: 4), 1), steel, stroke: false)
            fill(rect(CGRect(x: 3, y: 16, width: 9, height: 9), 2), steel, stroke: false)

            // Exhaust pipe behind the cab.
            fill(rect(CGRect(x: 96, y: 44, width: 4, height: 42), 1.5), NSColor(white: 0.55, alpha: 1))

            // Salt spreader body with warning stripes at the rear.
            let box = rect(CGRect(x: 8, y: 20, width: 88, height: 40), 4)
            fill(box, orange)
            ctx.saveGState()
            ctx.addPath(box)
            ctx.clip()
            ctx.setFillColor(darkOrange.cgColor)
            ctx.fill(CGRect(x: 8, y: 54, width: 88, height: 6))
            ctx.setFillColor(NSColor.white.cgColor)
            ctx.fill(CGRect(x: 8, y: 28, width: 88, height: 6))
            ctx.clip(to: CGRect(x: 8, y: 20, width: 14, height: 40))
            ctx.setFillColor(NSColor(red: 0.85, green: 0.1, blue: 0.1, alpha: 1).cgColor)
            var sx: CGFloat = 0
            while sx < 30 {
                ctx.move(to: CGPoint(x: sx, y: 20))
                ctx.addLine(to: CGPoint(x: sx + 5, y: 20))
                ctx.addLine(to: CGPoint(x: sx + 25, y: 60))
                ctx.addLine(to: CGPoint(x: sx + 20, y: 60))
                ctx.closePath()
                sx += 10
            }
            ctx.fillPath()
            ctx.restoreGState()

            // Snowflake emblem.
            let c = CGPoint(x: 58, y: 44)
            ctx.setFillColor(NSColor.white.cgColor)
            ctx.fillEllipse(in: CGRect(x: c.x - 9, y: c.y - 9, width: 18, height: 18))
            ctx.setStrokeColor(NSColor(red: 0.15, green: 0.45, blue: 0.85, alpha: 1).cgColor)
            ctx.setLineWidth(1.6)
            ctx.setLineCap(.round)
            for i in 0..<3 {
                let ang = CGFloat(i) * .pi / 3 + .pi / 2
                ctx.move(to: CGPoint(x: c.x - cos(ang) * 6.5, y: c.y - sin(ang) * 6.5))
                ctx.addLine(to: CGPoint(x: c.x + cos(ang) * 6.5, y: c.y + sin(ang) * 6.5))
            }
            ctx.strokePath()

            // Cab and hood.
            let cab = CGMutablePath()
            cab.move(to: CGPoint(x: 100, y: 20))
            cab.addLine(to: CGPoint(x: 146, y: 20))
            cab.addLine(to: CGPoint(x: 146, y: 40))
            cab.addQuadCurve(to: CGPoint(x: 138, y: 46), control: CGPoint(x: 146, y: 46))
            cab.addLine(to: CGPoint(x: 138, y: 70))
            cab.addQuadCurve(to: CGPoint(x: 131, y: 77), control: CGPoint(x: 138, y: 77))
            cab.addLine(to: CGPoint(x: 106, y: 77))
            cab.addQuadCurve(to: CGPoint(x: 100, y: 71), control: CGPoint(x: 100, y: 77))
            cab.closeSubpath()
            fill(cab, orange)

            // Window with a glare.
            let window = rect(CGRect(x: 111, y: 47, width: 24, height: 24), 3)
            fill(window, NSColor(red: 0.78, green: 0.91, blue: 1, alpha: 1))
            ctx.saveGState()
            ctx.addPath(window)
            ctx.clip()
            ctx.setFillColor(NSColor(white: 1, alpha: 0.7).cgColor)
            ctx.move(to: CGPoint(x: 126, y: 71))
            ctx.addLine(to: CGPoint(x: 132, y: 71))
            ctx.addLine(to: CGPoint(x: 118, y: 47))
            ctx.addLine(to: CGPoint(x: 112, y: 47))
            ctx.fillPath()
            ctx.restoreGState()

            // Door seam, handle, headlight.
            ctx.setStrokeColor(darkOrange.cgColor)
            ctx.setLineWidth(1)
            ctx.stroke(CGRect(x: 106, y: 24, width: 30, height: 19))
            fill(rect(CGRect(x: 127, y: 37, width: 6, height: 2), 1), steel, stroke: false)
            fill(rect(CGRect(x: 143, y: 31, width: 4, height: 7), 1.5), NSColor(red: 1, green: 0.96, blue: 0.7, alpha: 1))

            // Beacon on the roof.
            fill(rect(CGRect(x: 112, y: 76, width: 16, height: 3), 1), steel, stroke: false)
            fill(CGPath(ellipseIn: CGRect(x: 114, y: 77, width: 12, height: 9), transform: nil),
                 NSColor(red: 1, green: 0.62, blue: 0.05, alpha: 1))

            // Wheel arches.
            ctx.setFillColor(NSColor(white: 0.1, alpha: 1).cgColor)
            for x in [42, 112] as [CGFloat] {
                ctx.fillEllipse(in: CGRect(x: x - 16, y: -3, width: 32, height: 32))
            }

            // Blade: curved yellow moldboard with black stripes and a steel cutting edge.
            let blade = CGMutablePath()
            blade.move(to: CGPoint(x: 150, y: 3))
            blade.addLine(to: CGPoint(x: 169, y: 3))
            blade.addQuadCurve(to: CGPoint(x: 166, y: 44), control: CGPoint(x: 158, y: 20))
            blade.addLine(to: CGPoint(x: 154, y: 44))
            blade.addQuadCurve(to: CGPoint(x: 150, y: 3), control: CGPoint(x: 147, y: 24))
            blade.closeSubpath()
            fill(blade, NSColor(red: 1, green: 0.8, blue: 0.1, alpha: 1), stroke: false)
            ctx.saveGState()
            ctx.addPath(blade)
            ctx.clip()
            ctx.setFillColor(NSColor(white: 0.1, alpha: 1).cgColor)
            var y: CGFloat = -20
            while y < 50 {
                ctx.move(to: CGPoint(x: 140, y: y))
                ctx.addLine(to: CGPoint(x: 172, y: y + 18))
                ctx.addLine(to: CGPoint(x: 172, y: y + 24))
                ctx.addLine(to: CGPoint(x: 140, y: y + 6))
                ctx.closePath()
                y += 12
            }
            ctx.fillPath()
            ctx.restoreGState()
            ctx.addPath(blade)
            ctx.setStrokeColor(outline.cgColor)
            ctx.setLineWidth(1.2)
            ctx.strokePath()
            fill(rect(CGRect(x: 150, y: 0, width: 20, height: 4), 1), NSColor(white: 0.45, alpha: 1), stroke: false)
        }
    }

    static var plowWheel: SKTexture {
        make("plowWheel", size: CGSize(width: 26, height: 26)) { ctx, s in
            let c = CGPoint(x: s.width / 2, y: s.height / 2)
            ctx.setFillColor(NSColor(white: 0.12, alpha: 1).cgColor)
            ctx.fillEllipse(in: CGRect(x: 0.5, y: 0.5, width: 25, height: 25))
            ctx.setFillColor(NSColor(white: 0.7, alpha: 1).cgColor)
            ctx.fillEllipse(in: CGRect(x: c.x - 7, y: c.y - 7, width: 14, height: 14))
            ctx.setFillColor(NSColor(white: 0.35, alpha: 1).cgColor)
            for i in 0..<5 {
                let a = CGFloat(i) * 2 * .pi / 5
                let p = CGPoint(x: c.x + cos(a) * 4.2, y: c.y + sin(a) * 4.2)
                ctx.fillEllipse(in: CGRect(x: p.x - 1.3, y: p.y - 1.3, width: 2.6, height: 2.6))
            }
            ctx.setFillColor(NSColor(red: 0.97, green: 0.53, blue: 0.07, alpha: 1).cgColor)
            ctx.fillEllipse(in: CGRect(x: c.x - 1.8, y: c.y - 1.8, width: 3.6, height: 3.6))
        }
    }
}
