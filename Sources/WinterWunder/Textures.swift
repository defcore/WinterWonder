import AppKit
import SpriteKit

/// Procedurally drawn textures. Everything is rendered at 2x for Retina displays;
/// sprites must always get an explicit `size` in points.
@MainActor
enum Tex {
    private static var cache: [String: SKTexture] = [:]

    static let baubleColors: [NSColor] = [
        NSColor(red: 0.86, green: 0.08, blue: 0.14, alpha: 1),
        NSColor(red: 0.95, green: 0.74, blue: 0.18, alpha: 1),
        NSColor(red: 0.78, green: 0.80, blue: 0.85, alpha: 1),
        NSColor(red: 0.12, green: 0.34, blue: 0.86, alpha: 1),
        NSColor(red: 0.08, green: 0.58, blue: 0.30, alpha: 1),
        NSColor(red: 0.55, green: 0.18, blue: 0.76, alpha: 1),
    ]

    static func make(_ key: String, size: CGSize, scale: CGFloat = 2, draw: (CGContext, CGSize) -> Void) -> SKTexture {
        if let t = cache[key] { return t }
        let w = Int(size.width * scale), h = Int(size.height * scale)
        let cs = CGColorSpaceCreateDeviceRGB()
        guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
            return SKTexture()
        }
        ctx.scaleBy(x: scale, y: scale)
        let ns = NSGraphicsContext(cgContext: ctx, flipped: false)
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = ns
        draw(ctx, size)
        NSGraphicsContext.restoreGraphicsState()
        guard let img = ctx.makeImage() else { return SKTexture() }
        let t = SKTexture(cgImage: img)
        t.filteringMode = .linear
        cache[key] = t
        return t
    }

    nonisolated private static func radial(_ ctx: CGContext, center: CGPoint, radius: CGFloat, colors: [NSColor], locations: [CGFloat], startCenter: CGPoint? = nil) {
        let cgColors = colors.map { $0.cgColor } as CFArray
        guard let g = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: cgColors, locations: locations) else { return }
        ctx.drawRadialGradient(g, startCenter: startCenter ?? center, startRadius: 0, endCenter: center, endRadius: radius, options: [])
    }

    // MARK: Snow

    static var softDot: SKTexture {
        make("softDot", size: CGSize(width: 16, height: 16)) { ctx, s in
            radial(ctx, center: CGPoint(x: s.width / 2, y: s.height / 2), radius: s.width / 2,
                   colors: [.white, NSColor.white.withAlphaComponent(0.95), NSColor.white.withAlphaComponent(0)],
                   locations: [0, 0.45, 1])
        }
    }

    static var crystal: SKTexture {
        make("crystal", size: CGSize(width: 28, height: 28)) { ctx, s in
            let c = CGPoint(x: s.width / 2, y: s.height / 2)
            ctx.setStrokeColor(NSColor.white.cgColor)
            ctx.setLineCap(.round)
            ctx.setShadow(offset: .zero, blur: 2, color: NSColor(red: 0.7, green: 0.85, blue: 1, alpha: 0.9).cgColor)
            for i in 0..<6 {
                let a = CGFloat(i) * .pi / 3
                let dir = CGPoint(x: cos(a), y: sin(a))
                ctx.setLineWidth(1.6)
                ctx.move(to: c)
                ctx.addLine(to: CGPoint(x: c.x + dir.x * 12, y: c.y + dir.y * 12))
                ctx.strokePath()
                ctx.setLineWidth(1.1)
                for (dist, len) in [(5.0, 3.5), (8.5, 2.5)] as [(CGFloat, CGFloat)] {
                    let base = CGPoint(x: c.x + dir.x * dist, y: c.y + dir.y * dist)
                    for side in [-1.0, 1.0] as [CGFloat] {
                        let b = a + side * .pi / 4
                        ctx.move(to: base)
                        ctx.addLine(to: CGPoint(x: base.x + cos(b) * len, y: base.y + sin(b) * len))
                    }
                }
                ctx.strokePath()
            }
        }
    }

    static var glow: SKTexture {
        make("glow", size: CGSize(width: 64, height: 64)) { ctx, s in
            radial(ctx, center: CGPoint(x: 32, y: 32), radius: 32,
                   colors: [NSColor.white, NSColor.white.withAlphaComponent(0.45), NSColor.white.withAlphaComponent(0.12), NSColor.white.withAlphaComponent(0)],
                   locations: [0, 0.18, 0.5, 1])
        }
    }

    static var sparkle: SKTexture {
        make("sparkle", size: CGSize(width: 24, height: 24)) { ctx, s in
            let c = CGPoint(x: 12, y: 12)
            radial(ctx, center: c, radius: 7, colors: [.white, NSColor.white.withAlphaComponent(0)], locations: [0, 1])
            ctx.setFillColor(NSColor.white.cgColor)
            ctx.move(to: CGPoint(x: 12, y: 24))
            ctx.addQuadCurve(to: CGPoint(x: 24, y: 12), control: c)
            ctx.addQuadCurve(to: CGPoint(x: 12, y: 0), control: c)
            ctx.addQuadCurve(to: CGPoint(x: 0, y: 12), control: c)
            ctx.addQuadCurve(to: CGPoint(x: 12, y: 24), control: c)
            ctx.fillPath()
        }
    }

    static var splat: SKTexture {
        make("splat", size: CGSize(width: 72, height: 72)) { ctx, s in
            var rng = SeededRandom(seed: 42)
            let c = CGPoint(x: 36, y: 36)
            ctx.setShadow(offset: CGSize(width: 0, height: -1), blur: 3, color: NSColor(red: 0.5, green: 0.65, blue: 0.85, alpha: 0.8).cgColor)
            ctx.setFillColor(NSColor.white.cgColor)
            ctx.fillEllipse(in: CGRect(x: c.x - 17, y: c.y - 15, width: 34, height: 30))
            for i in 0..<11 {
                let a = CGFloat(i) / 11 * 2 * .pi + rng.next(-0.2, 0.2)
                let dist = rng.next(14, 30)
                let r = rng.next(2.5, 7)
                ctx.fillEllipse(in: CGRect(x: c.x + cos(a) * dist - r, y: c.y + sin(a) * dist - r, width: r * 2, height: r * 2))
            }
            // drips
            ctx.fill(CGRect(x: c.x - 6, y: c.y - 30, width: 5, height: 18))
            ctx.fillEllipse(in: CGRect(x: c.x - 7, y: c.y - 33, width: 7, height: 7))
        }
    }

    // MARK: Decorations

    static func bauble(_ index: Int) -> SKTexture {
        let base = baubleColors[index % baubleColors.count]
        return make("bauble\(index)", size: CGSize(width: 40, height: 48)) { ctx, s in
            let c = CGPoint(x: 20, y: 20)
            ctx.saveGState()
            ctx.addEllipse(in: CGRect(x: 2, y: 2, width: 36, height: 36))
            ctx.clip()
            let light = base.blended(withFraction: 0.55, of: .white) ?? base
            let dark = base.blended(withFraction: 0.55, of: .black) ?? base
            radial(ctx, center: c, radius: 19, colors: [light, base, dark], locations: [0, 0.45, 1],
                   startCenter: CGPoint(x: 13, y: 27))
            ctx.restoreGState()
            // glint
            ctx.setFillColor(NSColor.white.withAlphaComponent(0.75).cgColor)
            ctx.fillEllipse(in: CGRect(x: 9, y: 24, width: 8, height: 5))
            ctx.setFillColor(NSColor.white.withAlphaComponent(0.4).cgColor)
            ctx.fillEllipse(in: CGRect(x: 25, y: 8, width: 4, height: 3))
            // cap
            let gold = NSColor(red: 0.85, green: 0.7, blue: 0.3, alpha: 1)
            ctx.setFillColor(gold.cgColor)
            ctx.fill(CGRect(x: 15, y: 36, width: 10, height: 6))
            ctx.setStrokeColor(gold.cgColor)
            ctx.setLineWidth(1.5)
            ctx.strokeEllipse(in: CGRect(x: 17, y: 41, width: 6, height: 6))
        }
    }

    static var bulb: SKTexture {
        make("bulb", size: CGSize(width: 12, height: 20)) { ctx, s in
            ctx.setFillColor(NSColor.white.cgColor)
            let p = CGMutablePath()
            p.move(to: CGPoint(x: 6, y: 0))
            p.addCurve(to: CGPoint(x: 11, y: 11), control1: CGPoint(x: 10, y: 1), control2: CGPoint(x: 12, y: 7))
            p.addLine(to: CGPoint(x: 1, y: 11))
            p.addCurve(to: CGPoint(x: 6, y: 0), control1: CGPoint(x: 0, y: 7), control2: CGPoint(x: 2, y: 1))
            ctx.addPath(p)
            ctx.fillPath()
            ctx.setFillColor(NSColor(white: 0.25, alpha: 1).cgColor)
            ctx.fill(CGRect(x: 2.5, y: 11, width: 7, height: 8))
        }
    }

    static var santaHat: SKTexture {
        make("hat", size: CGSize(width: 70, height: 60)) { ctx, s in
            let red = NSColor(red: 0.82, green: 0.06, blue: 0.1, alpha: 1)
            let p = CGMutablePath()
            p.move(to: CGPoint(x: 8, y: 12))
            p.addCurve(to: CGPoint(x: 52, y: 52), control1: CGPoint(x: 12, y: 40), control2: CGPoint(x: 30, y: 58))
            p.addCurve(to: CGPoint(x: 60, y: 12), control1: CGPoint(x: 60, y: 44), control2: CGPoint(x: 62, y: 24))
            p.closeSubpath()
            ctx.saveGState()
            ctx.addPath(p)
            ctx.clip()
            radial(ctx, center: CGPoint(x: 30, y: 30), radius: 45,
                   colors: [red.blended(withFraction: 0.3, of: .white)!, red, red.blended(withFraction: 0.45, of: .black)!],
                   locations: [0, 0.5, 1], startCenter: CGPoint(x: 22, y: 34))
            ctx.restoreGState()
            ctx.setShadow(offset: CGSize(width: 0, height: -1), blur: 2, color: NSColor(white: 0, alpha: 0.35).cgColor)
            ctx.setFillColor(NSColor.white.cgColor)
            let band = CGPath(roundedRect: CGRect(x: 3, y: 3, width: 62, height: 14), cornerWidth: 7, cornerHeight: 7, transform: nil)
            ctx.addPath(band)
            ctx.fillPath()
            ctx.fillEllipse(in: CGRect(x: 46, y: 44, width: 15, height: 15))
        }
    }

    static var snowmanBody: SKTexture {
        make("snowman", size: CGSize(width: 80, height: 112)) { ctx, s in
            let shade = NSColor(red: 0.78, green: 0.86, blue: 0.97, alpha: 1)
            // arms
            ctx.setStrokeColor(NSColor(red: 0.4, green: 0.25, blue: 0.12, alpha: 1).cgColor)
            ctx.setLineWidth(2.5)
            ctx.setLineCap(.round)
            ctx.move(to: CGPoint(x: 26, y: 58)); ctx.addLine(to: CGPoint(x: 6, y: 74)); ctx.addLine(to: CGPoint(x: 2, y: 80))
            ctx.move(to: CGPoint(x: 9, y: 71)); ctx.addLine(to: CGPoint(x: 4, y: 68))
            ctx.move(to: CGPoint(x: 54, y: 58)); ctx.addLine(to: CGPoint(x: 72, y: 72)); ctx.addLine(to: CGPoint(x: 78, y: 70))
            ctx.move(to: CGPoint(x: 70, y: 70)); ctx.addLine(to: CGPoint(x: 72, y: 78))
            ctx.strokePath()
            func ball(_ c: CGPoint, _ r: CGFloat) {
                ctx.saveGState()
                ctx.addEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
                ctx.clip()
                radial(ctx, center: c, radius: r, colors: [.white, .white, shade], locations: [0, 0.55, 1],
                       startCenter: CGPoint(x: c.x - r * 0.35, y: c.y + r * 0.35))
                ctx.restoreGState()
            }
            ball(CGPoint(x: 40, y: 24), 23)
            ball(CGPoint(x: 40, y: 56), 17)
            ball(CGPoint(x: 40, y: 82), 13)
            // scarf
            ctx.setFillColor(NSColor(red: 0.8, green: 0.1, blue: 0.15, alpha: 1).cgColor)
            ctx.fill(CGRect(x: 28, y: 68, width: 24, height: 6))
            ctx.fill(CGRect(x: 44, y: 54, width: 6, height: 15))
            // buttons
            ctx.setFillColor(NSColor(white: 0.12, alpha: 1).cgColor)
            for y in [61, 53, 45] as [CGFloat] { ctx.fillEllipse(in: CGRect(x: 38, y: y - 2, width: 4, height: 4)) }
            // smile
            for i in 0..<5 {
                let a = CGFloat(i) / 4 * 0.9 + 1.12 * .pi
                ctx.fillEllipse(in: CGRect(x: 40 + cos(a) * 6.5 - 1, y: 81 + sin(a) * 6.5 - 1, width: 2, height: 2))
            }
            // carrot
            ctx.setFillColor(NSColor(red: 1, green: 0.5, blue: 0.1, alpha: 1).cgColor)
            ctx.move(to: CGPoint(x: 40, y: 84)); ctx.addLine(to: CGPoint(x: 58, y: 81)); ctx.addLine(to: CGPoint(x: 40, y: 80))
            ctx.fillPath()
            // top hat
            ctx.setFillColor(NSColor(white: 0.1, alpha: 1).cgColor)
            ctx.fill(CGRect(x: 26, y: 93, width: 28, height: 4))
            ctx.fill(CGRect(x: 31, y: 96, width: 18, height: 15))
            ctx.setFillColor(NSColor(red: 0.8, green: 0.1, blue: 0.15, alpha: 1).cgColor)
            ctx.fill(CGRect(x: 31, y: 97, width: 18, height: 3))
        }
    }

    static func emoji(_ e: String, points: CGFloat = 64) -> SKTexture {
        make("emoji-\(e)-\(points)", size: CGSize(width: points, height: points)) { ctx, s in
            let font = NSFont(name: "Apple Color Emoji", size: points * 0.82) ?? NSFont.systemFont(ofSize: points * 0.82)
            let str = NSAttributedString(string: e, attributes: [.font: font])
            let b = str.size()
            str.draw(at: CGPoint(x: (s.width - b.width) / 2, y: (s.height - b.height) / 2))
        }
    }
}

/// Small deterministic RNG so procedural art looks the same each launch.
struct SeededRandom {
    private var state: UInt64

    init(seed: UInt64) { state = seed &* 6364136223846793005 &+ 1442695040888963407 }

    mutating func nextUnit() -> CGFloat {
        state = state &* 6364136223846793005 &+ 1442695040888963407
        return CGFloat((state >> 33) % 1_000_000) / 1_000_000
    }

    mutating func next(_ lo: CGFloat, _ hi: CGFloat) -> CGFloat { lo + (hi - lo) * nextUnit() }
}

extension CGFloat {
    static func rnd(_ lo: CGFloat, _ hi: CGFloat) -> CGFloat { CGFloat.random(in: lo...hi) }
}

extension CGPoint {
    static func + (a: CGPoint, b: CGPoint) -> CGPoint { CGPoint(x: a.x + b.x, y: a.y + b.y) }
    static func - (a: CGPoint, b: CGPoint) -> CGPoint { CGPoint(x: a.x - b.x, y: a.y - b.y) }
    func distance(to o: CGPoint) -> CGFloat { hypot(x - o.x, y - o.y) }
}

extension CGVector {
    var length: CGFloat { hypot(dx, dy) }
}
