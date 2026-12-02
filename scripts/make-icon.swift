// Renders the app icon (1024x1024 PNG). Usage: swift scripts/make-icon.swift <output.png>
import AppKit

let size: CGFloat = 1024
let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "icon.png"
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size), pixelsHigh: Int(size), bitsPerSample: 8,
                           samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                           bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)

// macOS icon grid: 824pt rounded square centered on a 1024 canvas.
let inset: CGFloat = 100
let rect = CGRect(x: inset, y: inset, width: size - 2 * inset, height: size - 2 * inset)
let shape = NSBezierPath(roundedRect: rect, xRadius: 185, yRadius: 185)
NSGraphicsContext.current?.saveGraphicsState()
let shadow = NSShadow()
shadow.shadowColor = NSColor(white: 0, alpha: 0.35)
shadow.shadowBlurRadius = 24
shadow.shadowOffset = NSSize(width: 0, height: -10)
shadow.set()
NSColor.black.setFill()
shape.fill()
NSGraphicsContext.current?.restoreGraphicsState()

NSGraphicsContext.current?.saveGraphicsState()
shape.addClip()
NSGradient(colors: [NSColor(red: 0.05, green: 0.10, blue: 0.28, alpha: 1),
                    NSColor(red: 0.16, green: 0.30, blue: 0.62, alpha: 1)])!.draw(in: rect, angle: 90)

// Falling flakes
var seed: UInt64 = 11
func rnd() -> CGFloat {
    seed = seed &* 6364136223846793005 &+ 1442695040888963407
    return CGFloat((seed >> 33) % 10_000) / 10_000
}
for _ in 0..<70 {
    let r = 4 + rnd() * 10
    let p = CGPoint(x: rect.minX + rnd() * rect.width, y: rect.minY + 200 + rnd() * (rect.height - 200))
    NSColor(white: 1, alpha: 0.55 + rnd() * 0.45).setFill()
    NSBezierPath(ovalIn: CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)).fill()
}

// Snow drift
let drift = NSBezierPath()
drift.move(to: CGPoint(x: rect.minX, y: rect.minY))
drift.line(to: CGPoint(x: rect.minX, y: rect.minY + 210))
drift.curve(to: CGPoint(x: rect.midX, y: rect.minY + 250),
            controlPoint1: CGPoint(x: rect.minX + 180, y: rect.minY + 300),
            controlPoint2: CGPoint(x: rect.midX - 160, y: rect.minY + 190))
drift.curve(to: CGPoint(x: rect.maxX, y: rect.minY + 230),
            controlPoint1: CGPoint(x: rect.midX + 160, y: rect.minY + 310),
            controlPoint2: CGPoint(x: rect.maxX - 140, y: rect.minY + 180))
drift.line(to: CGPoint(x: rect.maxX, y: rect.minY))
drift.close()
NSColor(red: 0.62, green: 0.76, blue: 0.95, alpha: 1).setFill()
let rim = drift.copy() as! NSBezierPath
rim.transform(using: AffineTransform(translationByX: 0, byY: 10))
rim.fill()
NSColor.white.setFill()
drift.fill()

// Light string across the top
let colors: [NSColor] = [.systemRed, .systemGreen, .systemYellow, .systemBlue]
let wire = NSBezierPath()
let a = CGPoint(x: rect.minX - 10, y: rect.maxY - 120), b = CGPoint(x: rect.maxX + 10, y: rect.maxY - 120)
wire.move(to: a)
wire.curve(to: b, controlPoint1: CGPoint(x: rect.minX + 250, y: rect.maxY - 300), controlPoint2: CGPoint(x: rect.maxX - 250, y: rect.maxY - 300))
wire.lineWidth = 10
NSColor(red: 0.1, green: 0.3, blue: 0.15, alpha: 1).setStroke()
wire.stroke()
for i in 0..<9 {
    let t = (CGFloat(i) + 0.5) / 9
    let mt = 1 - t
    let c1 = CGPoint(x: rect.minX + 250, y: rect.maxY - 300), c2 = CGPoint(x: rect.maxX - 250, y: rect.maxY - 300)
    let x = mt * mt * mt * a.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * b.x
    let y = mt * mt * mt * a.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * b.y
    let col = colors[i % colors.count]
    NSGradient(colors: [col.withAlphaComponent(0.55), col.withAlphaComponent(0)])!
        .draw(in: NSBezierPath(ovalIn: CGRect(x: x - 50, y: y - 80, width: 100, height: 100)), relativeCenterPosition: .zero)
    col.setFill()
    NSBezierPath(ovalIn: CGRect(x: x - 16, y: y - 52, width: 32, height: 44)).fill()
}
NSGraphicsContext.current?.restoreGraphicsState()

// Snowman (vector, so it stays sharp at every size)
func ball(_ c: CGPoint, _ r: CGFloat) {
    let path = NSBezierPath(ovalIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r))
    NSGradient(colors: [.white, .white, NSColor(red: 0.74, green: 0.83, blue: 0.96, alpha: 1)], atLocations: [0, 0.5, 1],
               colorSpace: .deviceRGB)!.draw(in: path, relativeCenterPosition: NSPoint(x: -0.35, y: 0.35))
}
let cx = size / 2
// arms
let arms = NSBezierPath()
arms.lineWidth = 16
arms.lineCapStyle = .round
arms.move(to: CGPoint(x: cx - 95, y: 470)); arms.line(to: CGPoint(x: cx - 230, y: 570)); arms.line(to: CGPoint(x: cx - 262, y: 610))
arms.move(to: CGPoint(x: cx - 205, y: 552)); arms.line(to: CGPoint(x: cx - 250, y: 540))
arms.move(to: CGPoint(x: cx + 95, y: 470)); arms.line(to: CGPoint(x: cx + 230, y: 570)); arms.line(to: CGPoint(x: cx + 275, y: 560))
arms.move(to: CGPoint(x: cx + 205, y: 552)); arms.line(to: CGPoint(x: cx + 215, y: 610))
NSColor(red: 0.42, green: 0.26, blue: 0.12, alpha: 1).setStroke()
arms.stroke()
ball(CGPoint(x: cx, y: 300), 170)
ball(CGPoint(x: cx, y: 500), 120)
ball(CGPoint(x: cx, y: 660), 92)
// scarf
NSColor(red: 0.82, green: 0.1, blue: 0.14, alpha: 1).setFill()
NSBezierPath(roundedRect: CGRect(x: cx - 95, y: 568, width: 190, height: 40), xRadius: 18, yRadius: 18).fill()
NSBezierPath(roundedRect: CGRect(x: cx + 30, y: 470, width: 44, height: 110), xRadius: 14, yRadius: 14).fill()
// coal: buttons, eyes, smile
NSColor(white: 0.1, alpha: 1).setFill()
for y in [520.0, 450.0, 360.0, 280.0] as [CGFloat] { NSBezierPath(ovalIn: CGRect(x: cx - 14, y: y - 14, width: 28, height: 28)).fill() }
for ex in [-34.0, 34.0] as [CGFloat] { NSBezierPath(ovalIn: CGRect(x: cx + ex - 13, y: 680, width: 26, height: 30)).fill() }
for i in 0..<5 {
    let a = 1.2 * .pi + CGFloat(i) / 4 * 0.6 * .pi
    NSBezierPath(ovalIn: CGRect(x: cx + cos(a) * 40 - 7, y: 668 + sin(a) * 40 - 7, width: 14, height: 14)).fill()
}
// carrot
let carrot = NSBezierPath()
carrot.move(to: CGPoint(x: cx, y: 672)); carrot.line(to: CGPoint(x: cx + 120, y: 650)); carrot.line(to: CGPoint(x: cx, y: 646)); carrot.close()
NSColor(red: 1, green: 0.5, blue: 0.1, alpha: 1).setFill()
carrot.fill()
// top hat
NSColor(white: 0.08, alpha: 1).setFill()
NSBezierPath(roundedRect: CGRect(x: cx - 120, y: 730, width: 240, height: 26), xRadius: 12, yRadius: 12).fill()
NSBezierPath(roundedRect: CGRect(x: cx - 78, y: 745, width: 156, height: 130), xRadius: 10, yRadius: 10).fill()
NSColor(red: 0.82, green: 0.1, blue: 0.14, alpha: 1).setFill()
NSBezierPath(rect: CGRect(x: cx - 78, y: 756, width: 156, height: 24)).fill()

NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
print("wrote \(out)")
