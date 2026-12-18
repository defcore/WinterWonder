import AppKit
import SpriteKit
import SwiftUI

/// Borderless, transparent, click-through window covering one screen.
final class OverlayWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

final class OverlaySKView: SKView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func resetCursorRects() {
        if MainActor.assumeIsolated({ AppState.shared.decoMode }) {
            addCursorRect(bounds, cursor: .crosshair)
        }
    }
}

@MainActor
final class OverlayManager {
    static let shared = OverlayManager()

    /// Above the menu bar so snow also falls over it and piles on maximized windows stay visible.
    /// Our own panels (settings popover, decoration toolbar) go one level higher.
    static let overlayLevel = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 2)

    private var windows: [OverlayWindow] = []
    private var toolbar: NSPanel?
    private var screenObserver: NSObjectProtocol?

    func start() {
        rebuild()
        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main
        ) { _ in
            MainActor.assumeIsolated { OverlayManager.shared.screensChanged() }
        }
    }

    /// Screens as the overlays were built for them: frame and scale.
    private var builtLayout: [String] = []

    private static func layout() -> [String] {
        NSScreen.screens.map { "\(NSStringFromRect($0.frame)) @\($0.backingScaleFactor)" }.sorted()
    }

    /// macOS posts the screen notification also when only the Dock or menu bar changes (a full-screen
    /// window closing, Dock hiding). Rebuilding would drop the falling snow, so only rebuild when a
    /// screen was added, removed, moved, resized or rescaled.
    private func screensChanged() {
        if Self.layout() != builtLayout || windows.isEmpty { rebuild() }
    }

    func rebuild() {
        builtLayout = Self.layout()
        for w in windows { w.orderOut(nil) }
        windows.removeAll()
        let level = Self.overlayLevel
        for screen in NSScreen.screens {
            let w = OverlayWindow(contentRect: screen.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            w.setFrame(screen.frame, display: false)
            w.isOpaque = false
            w.backgroundColor = .clear
            w.hasShadow = false
            w.level = level
            w.ignoresMouseEvents = !AppState.shared.decoMode
            w.acceptsMouseMovedEvents = true
            w.isReleasedWhenClosed = false
            w.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]

            let view = OverlaySKView(frame: CGRect(origin: .zero, size: screen.frame.size))
            view.allowsTransparency = true
            view.ignoresSiblingOrder = true
            view.preferredFramesPerSecond = AppSettings.shared.highFrameRate ? 60 : 30
            w.contentView = view
            view.presentScene(OverlayScene(screenFrame: screen.frame))
            w.orderFrontRegardless()
            windows.append(w)
        }
    }

    func view(for screen: NSScreen) -> SKView? {
        windows.first { $0.frame == screen.frame }?.contentView as? SKView
    }

    func applyFrameRate() {
        let fps = AppSettings.shared.highFrameRate ? 60 : 30
        for w in windows { (w.contentView as? SKView)?.preferredFramesPerSecond = fps }
    }

    func setDecoMode(_ on: Bool) {
        for w in windows {
            w.ignoresMouseEvents = !on
            if let v = w.contentView { w.invalidateCursorRects(for: v) }
        }
        if on {
            NSApp.activate(ignoringOtherApps: true)
            let mouse = NSEvent.mouseLocation
            let target = windows.first { $0.frame.contains(mouse) } ?? windows.first
            target?.makeKeyAndOrderFront(nil)
            showToolbar(near: mouse)
        } else {
            SnowWorld.shared.decoShovel = false
            toolbar?.orderOut(nil)
            for w in windows { w.orderFrontRegardless() }
        }
    }

    private func showToolbar(near p: CGPoint) {
        if toolbar == nil {
            let panel = NSPanel(contentRect: CGRect(x: 0, y: 0, width: 640, height: 150),
                                styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = true
            panel.level = NSWindow.Level(rawValue: Self.overlayLevel.rawValue + 1)
            panel.isMovableByWindowBackground = true
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
            panel.becomesKeyOnlyIfNeeded = true
            let host = NSHostingView(rootView: DecoToolbar())
            panel.contentView = host
            panel.setContentSize(host.fittingSize)
            toolbar = panel
        }
        guard let panel = toolbar else { return }
        let screen = NSScreen.screens.first { $0.frame.contains(p) } ?? NSScreen.main
        if let vf = screen?.visibleFrame {
            let size = panel.frame.size
            panel.setFrameOrigin(CGPoint(x: vf.midX - size.width / 2, y: vf.maxY - size.height - 10))
        }
        panel.orderFrontRegardless()
    }
}
