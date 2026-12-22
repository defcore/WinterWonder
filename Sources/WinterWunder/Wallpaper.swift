import AppKit
import ApplicationServices
import WebKit

/// Scenes of the live wallpaper. The drawing lives in wallpaper/ (shared with Windows) and is
/// bundled into `wallpaperHTML` by scripts/gen-wallpaper.js.
enum WallpaperScene: String, CaseIterable, Identifiable {
    case off, daily, ski, lake, village, sledding, wildlife, market, train, antarctic, aurora, workshop, icestock
    case townhouses, hillside, refuge, road
    case autumn, beach, forest, meadow, farm, underwater

    var id: String { rawValue }

    var label: String { L("wallpaper.\(rawValue)") }

    /// The label without the emoji it starts with.
    var name: String { label.split(separator: " ", maxSplits: 1).last.map(String.init) ?? label }

    static let winterScenes: [WallpaperScene] = [
        .ski, .lake, .village, .sledding, .wildlife, .market, .train, .antarctic, .aurora, .workshop, .icestock,
        .townhouses, .hillside, .refuge, .road,
    ]
    static let otherScenes: [WallpaperScene] = [.autumn, .beach, .forest, .meadow, .farm, .underwater]
}

/// Time of day of the live wallpaper: follow the clock or stay fixed.
enum WallpaperTime: String, CaseIterable, Identifiable {
    case auto, day, dawn, dusk, night

    var id: String { rawValue }

    var label: String { L("wallpaperTime.\(rawValue)") }
}

/// Window at desktop level: above the system wallpaper, below the Finder desktop icons.
final class WallpaperWindow: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

/// A live wallpaper per screen that adapts to where the desktop icons are.
@MainActor
final class WallpaperManager: NSObject, WKNavigationDelegate {
    static let shared = WallpaperManager()

    private struct Entry {
        let window: WallpaperWindow
        let view: WKWebView
        let screenFrame: CGRect
        var loaded = false
        var lastIcons = ""
    }

    private var entries: [Entry] = []
    private var timer: Timer?
    private var builtLayout: [String] = []
    private var screenObserver: NSObjectProtocol?
    private var askedForAccess = false

    /// Creates, switches or removes the wallpaper windows to match the setting and the screens.
    func apply() {
        let scene = AppSettings.shared.wallpaper
        guard scene != .off else {
            tearDown()
            return
        }
        if screenObserver == nil {
            screenObserver = NotificationCenter.default.addObserver(
                forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main
            ) { _ in
                MainActor.assumeIsolated {
                    let m = WallpaperManager.shared
                    if AppSettings.shared.wallpaper != .off && Self.layout() != m.builtLayout { m.rebuild() }
                }
            }
        }
        if entries.isEmpty || Self.layout() != builtLayout {
            rebuild()
        } else {
            for e in entries where e.loaded { configure(e.view) }
        }
        requestAccessIfNeeded()
    }

    private static func layout() -> [String] {
        NSScreen.screens.map { "\(NSStringFromRect($0.frame)) @\($0.backingScaleFactor)" }.sorted()
    }

    private func tearDown() {
        timer?.invalidate()
        timer = nil
        for e in entries { e.window.orderOut(nil) }
        entries.removeAll()
    }

    private func rebuild() {
        tearDown()
        builtLayout = Self.layout()
        // Desktop level + 1: in front of the system wallpaper, far below the desktop icons.
        let level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
        for screen in NSScreen.screens {
            let w = WallpaperWindow(contentRect: screen.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            w.setFrame(screen.frame, display: false)
            w.level = level
            w.isOpaque = true
            w.hasShadow = false
            w.ignoresMouseEvents = true
            w.isReleasedWhenClosed = false
            w.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
            let view = WKWebView(frame: CGRect(origin: .zero, size: screen.frame.size), configuration: WKWebViewConfiguration())
            view.navigationDelegate = self
            w.contentView = view
            view.loadHTMLString(wallpaperHTML, baseURL: nil)
            w.orderFrontRegardless()
            entries.append(Entry(window: w, view: view, screenFrame: screen.frame))
        }
        timer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { _ in
            MainActor.assumeIsolated { WallpaperManager.shared.pollIcons() }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let i = entries.firstIndex(where: { $0.view === webView }) else { return }
        entries[i].loaded = true
        entries[i].lastIcons = ""
        configure(webView)
        pollIcons()
    }

    /// Sends the scene, the time-of-day mode and the icon shape from the settings.
    /// Finder reports only the icon pictures; the engine assumes the names below them.
    private func configure(_ view: WKWebView) {
        let s = AppSettings.shared
        let shape = "{scale:\(s.wallpaperScale),merge:\(s.wallpaperMerge),clearLabels:\(s.wallpaperClearLabels)}"
        run(view, "WWWallpaper.setTimeMode('\(s.wallpaperTime.rawValue)'); WWWallpaper.setIconShape(\(shape)); WWWallpaper.setScene('\(s.wallpaper.rawValue)')")
    }

    private func run(_ view: WKWebView, _ js: String) {
        view.evaluateJavaScript(js, completionHandler: nil)
    }

    /// Sends every screen its icons as JSON in screen-local points (y down), only when they changed.
    private func pollIcons() {
        guard !entries.isEmpty else { return }
        let icons = DesktopIcons.read()
        let primaryHeight = NSScreen.screens.first?.frame.height ?? 0
        for i in entries.indices where entries[i].loaded {
            let f = entries[i].screenFrame
            // Accessibility coordinates start at the top left of the primary screen, y down.
            let top = primaryHeight - f.maxY
            let mine = icons.filter { f.minX <= $0.midX && $0.midX < f.maxX && top <= $0.midY && $0.midY < top + f.height }
            let json = "[" + mine.map {
                "{\"x\":\(Int($0.minX - f.minX)),\"y\":\(Int($0.minY - top)),\"w\":\(Int($0.width)),\"h\":\(Int($0.height))}"
            }.joined(separator: ",") + "]"
            guard json != entries[i].lastIcons else { continue }
            entries[i].lastIcons = json
            run(entries[i].view, "WWWallpaper.setIcons(\(json))")
        }
    }

    /// The icon positions come from Finder through the Accessibility API; ask once for access.
    private func requestAccessIfNeeded() {
        guard !askedForAccess, !AXIsProcessTrusted() else { return }
        askedForAccess = true
        let options = ["AXTrustedCheckOptionPrompt": true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(options)
    }

    var hasAccess: Bool { AXIsProcessTrusted() }

    func openAccessSettings() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
            NSWorkspace.shared.open(url)
        }
    }
}

/// Positions of the icons on the Finder desktop, read through the Accessibility API.
enum DesktopIcons {
    /// Icon frames in global coordinates (top left of the primary screen, y down), or [] without access.
    static func read() -> [CGRect] {
        guard AXIsProcessTrusted(),
              let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first
        else { return [] }
        let app = AXUIElementCreateApplication(finder.processIdentifier)
        AXUIElementSetMessagingTimeout(app, 0.5)
        var out: [CGRect] = []
        // The desktop is a scroll area of Finder (not inside a window); its icons are images in it.
        for child in children(of: app) where role(of: child) == kAXScrollAreaRole as String {
            collect(child, depth: 0, into: &out)
        }
        return out
    }

    private static func collect(_ element: AXUIElement, depth: Int, into out: inout [CGRect]) {
        guard depth < 4 else { return }
        for child in children(of: element) {
            let r = role(of: child)
            if r == kAXImageRole as String, let f = frame(of: child), f.width > 4, f.height > 4 {
                out.append(f)
            } else if r == kAXGroupRole as String || r == kAXListRole as String || r == "AXGrid" {
                collect(child, depth: depth + 1, into: &out)
            }
        }
    }

    private static func children(of element: AXUIElement) -> [AXUIElement] {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXChildrenAttribute as CFString, &value) == .success,
              let list = value as? [AXUIElement] else { return [] }
        return list
    }

    private static func role(of element: AXUIElement) -> String {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXRoleAttribute as CFString, &value) == .success else { return "" }
        return value as? String ?? ""
    }

    private static func frame(of element: AXUIElement) -> CGRect? {
        var posValue: CFTypeRef?
        var sizeValue: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXPositionAttribute as CFString, &posValue) == .success,
              AXUIElementCopyAttributeValue(element, kAXSizeAttribute as CFString, &sizeValue) == .success,
              let posRef = posValue, let sizeRef = sizeValue,
              CFGetTypeID(posRef) == AXValueGetTypeID(), CFGetTypeID(sizeRef) == AXValueGetTypeID()
        else { return nil }
        var pos = CGPoint.zero
        var size = CGSize.zero
        // swiftlint:disable:next force_cast
        AXValueGetValue(posRef as! AXValue, .cgPoint, &pos)
        // swiftlint:disable:next force_cast
        AXValueGetValue(sizeRef as! AXValue, .cgSize, &size)
        return CGRect(origin: pos, size: size)
    }
}
