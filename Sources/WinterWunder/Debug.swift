import AppKit
import SpriteKit
import SwiftUI

/// Developer helpers, enabled only through launch arguments:
///   -WWDemo YES             places sample decorations and starts a blizzard
///   -WWSnapshotDir <path>   writes a PNG of every overlay (composited over window outlines) after 40 s
@MainActor
enum DebugTools {
    static func setUpFromLaunchArguments() {
        let d = UserDefaults.standard
        if d.bool(forKey: "WWDemo") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { demo() }
        }
        if let list = d.string(forKey: "WWAdventOpen") {
            // Opens doors ("4" or "1,9,12", with -WWAdventDay) after the overlays are up, e.g. to watch effects.
            let days = list.split(separator: ",").compactMap { Int($0) }.filter { (1...24).contains($0) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                let store = AdventStore.shared
                for day in days { store.open(store.doors[day - 1]) }
            }
        }
        if d.bool(forKey: "WWAdventShow") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { AdventWindow.shared.show() }
        }
        if d.bool(forKey: "WWPlowTest") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { plowTest() }
        }
        if let dir = d.string(forKey: "WWRenderUI") {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { renderUI(to: dir) }
        }
        if let dir = d.string(forKey: "WWSnapshotDir") {
            // -WWSnapshotDelay <s> and -WWSnapshotCount <n> (one every 2 s) are optional.
            let delay = d.object(forKey: "WWSnapshotDelay") == nil ? 40 : d.double(forKey: "WWSnapshotDelay")
            let count = max(1, d.integer(forKey: "WWSnapshotCount"))
            for k in 0..<count {
                DispatchQueue.main.asyncAfter(deadline: .now() + delay + Double(k) * 2) {
                    snapshot(to: dir, suffix: count > 1 ? "-\(k)" : "")
                }
            }
        }
    }

    static func demo() {
        let world = SnowWorld.shared
        let store = DecorationStore.shared
        world.startBlizzard(seconds: 30)
        guard let screen = NSScreen.main?.frame else { return }
        if let w = world.windows.first(where: { screen.intersects($0.frame) && $0.frame.width > 400 }) {
            let f = w.frame
            for (i, fx) in [0.25, 0.4, 0.55, 0.7].enumerated() {
                store.place(i == 2 ? .sticker("🔔") : .bauble(i), at: CGPoint(x: f.minX + f.width * fx, y: f.maxY - 2))
            }
            store.place(.hat, at: CGPoint(x: f.maxX - 60, y: f.maxY - 4))
            store.addLights(from: store.anchor(at: CGPoint(x: f.minX + 20, y: f.maxY - 3), snapTop: true),
                            CGPoint(x: f.minX + 20, y: f.maxY),
                            to: Anchor(windowID: nil, offset: CGPoint(x: screen.minX + 10, y: screen.maxY - 40)),
                            CGPoint(x: screen.minX + 10, y: screen.maxY - 40))
            store.addLights(from: store.anchor(at: CGPoint(x: f.maxX - 20, y: f.maxY - 3), snapTop: true),
                            CGPoint(x: f.maxX - 20, y: f.maxY),
                            to: Anchor(windowID: nil, offset: CGPoint(x: screen.maxX - 10, y: screen.maxY - 40)),
                            CGPoint(x: screen.maxX - 10, y: screen.maxY - 40))
        }
        store.place(.snowman, at: CGPoint(x: screen.minX + screen.width * 0.15, y: screen.minY + 5))
        store.say("Demo-Modus ❄️", at: CGPoint(x: screen.midX, y: screen.midY), ttl: 60)
        SantaController.shared.callNow()
        // Give the blizzard time to build up snow on the ground, then send the plow.
        DispatchQueue.main.asyncAfter(deadline: .now() + 31) { PlowController.shared.callNow() }
    }

    /// Covers every screen's ground with a wavy snow layer and sends the plow across the first screen.
    static func plowTest() {
        for s in SnowWorld.shared.surfaces.values where s.isGround {
            for i in s.heights.indices {
                let x = CGFloat(i)
                s.heights[i] = 16 + 8 * sin(x * 0.05) + 5 * sin(x * 0.013 + 1)
            }
            s.active = true
            s.version += 1
        }
        let screens = NSScreen.screens
        let index = min(max(0, UserDefaults.standard.integer(forKey: "WWPlowScreen")), screens.count - 1)
        if !screens.isEmpty { PlowController.shared.start(on: screens[index].frame) }
    }

    /// Renders the panels and every area of the settings window in every language to PNG files.
    static func renderUI(to dir: String) {
        let previous = L10n.index
        for (i, code) in L10n.codes.enumerated() {
            L10n.index = i
            renderSettings(to: dir, code: code)
            let views: [(String, AnyView)] = [
                ("quick", AnyView(QuickPanelView())),
                ("toolbar", AnyView(DecoToolbar())),
                ("advent", AnyView(AdventCalendarView())),
            ]
            for (name, view) in views {
                let renderer = ImageRenderer(content: view.environment(\.colorScheme, .dark).background(Color(white: 0.12)))
                renderer.scale = 2
                if let img = renderer.cgImage {
                    let url = URL(fileURLWithPath: dir).appendingPathComponent("mac-\(name)-\(code).png")
                    try? NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:])?.write(to: url)
                }
            }
        }
        L10n.index = previous
    }

    /// Draws one area of the settings window, light and dark, in an off-screen window:
    /// ImageRenderer cannot draw scroll views and AppKit controls.
    private static func renderSettings(to dir: String, code: String) {
        for (theme, appearance) in [("light", NSAppearance.Name.aqua), ("dark", .darkAqua)] {
            for pane in SettingsPane.allCases {
                let size = CGSize(width: 900, height: 640)
                let host = NSHostingView(rootView: SettingsView(pane: pane))
                let window = NSWindow(contentRect: CGRect(origin: CGPoint(x: -4000, y: -4000), size: size),
                                      styleMask: [.borderless], backing: .buffered, defer: false)
                window.isReleasedWhenClosed = false
                window.appearance = NSAppearance(named: appearance)
                window.contentView = host
                window.setContentSize(size)
                window.orderFrontRegardless()
                // Lets SwiftUI build the scroll view's contents.
                RunLoop.main.run(until: Date().addingTimeInterval(0.3))
                if let rep = host.bitmapImageRepForCachingDisplay(in: host.bounds) {
                    host.cacheDisplay(in: host.bounds, to: rep)
                    let url = URL(fileURLWithPath: dir).appendingPathComponent("mac-settings-\(pane.rawValue)-\(theme)-\(code).png")
                    try? rep.representation(using: .png, properties: [:])?.write(to: url)
                }
                window.orderOut(nil)
            }
        }
    }

    static func snapshot(to dir: String, suffix: String = "") {
        let world = SnowWorld.shared
        var report = "screens: \(NSScreen.screens.map { NSStringFromRect($0.frame) })\n"
        report += "time=\(world.time) plow=\(PlowController.shared.isDriving) front=\(PlowController.shared.front)\n"
        for w in world.windows { report += "window \(w.id) \(NSStringFromRect(w.frame))\n" }
        for s in world.surfaces.values.sorted(by: { $0.key < $1.key }) {
            report += "surface \(s.key) ground=\(s.isGround) visible=\(s.visible) active=\(s.active) base=\(s.baseY) x=\(s.frame.minX)..\(s.frame.maxX) max=\(s.heights.max() ?? 0) spans=\(s.spans.map { "\(Int($0.lowerBound))-\(Int($0.upperBound))" })\n"
        }
        try? report.write(toFile: dir + "/report\(suffix).txt", atomically: true, encoding: .utf8)
        for (i, screen) in NSScreen.screens.enumerated() {
            guard let view = OverlayManager.shared.view(for: screen),
                  let overlay = SKView(frame: view.bounds).texture(from: view.scene)?.cgImage() else { continue }
            let f = screen.frame
            let w = overlay.width, h = overlay.height
            guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                                      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { continue }
            let sx = CGFloat(w) / f.width, sy = CGFloat(h) / f.height
            ctx.setFillColor(NSColor(red: 0.12, green: 0.16, blue: 0.24, alpha: 1).cgColor)
            ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
            for win in world.windows.reversed() {
                let r = CGRect(x: (win.frame.minX - f.minX) * sx, y: (win.frame.minY - f.minY) * sy,
                               width: win.frame.width * sx, height: win.frame.height * sy)
                ctx.setFillColor(NSColor(white: 0.32, alpha: 1).cgColor)
                ctx.fill(r)
                ctx.setStrokeColor(NSColor(white: 0.6, alpha: 1).cgColor)
                ctx.stroke(r, width: 2)
            }
            ctx.draw(overlay, in: CGRect(x: 0, y: 0, width: w, height: h))
            guard let img = ctx.makeImage() else { continue }
            let rep = NSBitmapImageRep(cgImage: img)
            let url = URL(fileURLWithPath: dir).appendingPathComponent("overlay-\(i)\(suffix).png")
            try? rep.representation(using: .png, properties: [:])?.write(to: url)
        }
    }
}
