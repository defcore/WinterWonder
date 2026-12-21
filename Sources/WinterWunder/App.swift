import AppKit
import Carbon.HIToolbox
import Combine
import SwiftUI

// MARK: - Status bar

@MainActor
final class StatusBarController: NSObject, NSPopoverDelegate {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let popover = NSPopover()
    private var cancellables = Set<AnyCancellable>()
    private var timer: Timer?

    override init() {
        super.init()
        popover.behavior = .transient
        popover.delegate = self
        let view = QuickPanelView(close: { [weak self] in self?.popover.performClose(nil) },
                                  openSettings: { SettingsWindow.shared.show() })
        popover.contentViewController = NSHostingController(rootView: view)

        if let button = item.button {
            button.target = self
            button.action = #selector(toggle(_:))
            button.sendAction(on: [.leftMouseUp, .rightMouseUp])
            // A monochrome template snowflake, like other menu bar icons: macOS tints it
            // white or black to match the menu bar.
            let flake = NSImage(systemSymbolName: "snowflake", accessibilityDescription: "WinterWunder")
            flake?.isTemplate = true
            button.image = flake
            button.imagePosition = .imageLeading
        }
        updateTitle()
        AppSettings.shared.$countdown
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in self?.updateTitle() }
            .store(in: &cancellables)
        AppSettings.shared.$language
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in self?.updateTitle() }
            .store(in: &cancellables)
        AdventStore.shared.$opened
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in self?.updateTitle() }
            .store(in: &cancellables)
        Updater.shared.$state
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in self?.updateTitle() }
            .store(in: &cancellables)
        timer = Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.updateTitle() }
        }
    }

    private func updateTitle() {
        guard let button = item.button else { return }
        // $countdown publishes before the property is stored, so read it on the next run loop pass.
        DispatchQueue.main.async {
            // Text next to the snowflake: the countdown, if on. Plain text, so it takes the
            // menu bar's color too.
            var title = AppSettings.shared.countdown ? Countdown.shortText : ""
            // The advent door keeps its color while today's door is still closed.
            if AdventStore.shared.pending != nil { title += " 🚪" }
            // An arrow while a downloaded update waits to be installed.
            if case .ready = Updater.shared.state { title += " ↑" }
            title = title.trimmingCharacters(in: .whitespaces)
            button.imagePosition = title.isEmpty ? .imageOnly : .imageLeading
            button.title = title
        }
    }

    @objc private func toggle(_ sender: Any?) {
        if popover.isShown {
            popover.performClose(sender)
        } else if let button = item.button {
            NSApp.activate(ignoringOtherApps: true)
            popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
            raisePopover()
            popover.contentViewController?.view.window?.makeKey()
        }
    }

    func popoverDidShow(_ notification: Notification) {
        raisePopover()
    }

    /// The snow overlay sits above the menu bar, higher than the popover's own window, so falling
    /// snow and the snow piled on the windows below would show through the settings. Lift the
    /// popover above the overlay, at the level of the decoration toolbar.
    private func raisePopover() {
        guard let window = popover.contentViewController?.view.window else { return }
        let level = NSWindow.Level(rawValue: OverlayManager.overlayLevel.rawValue + 1)
        if window.level != level { window.level = level }
    }
}

// MARK: - Global hot keys (Carbon, no permission needed)

@MainActor
final class HotKeyCenter {
    static let shared = HotKeyCenter()

    private var actions: [UInt32: () -> Void] = [:]
    private var refs: [EventHotKeyRef?] = []
    private var installed = false
    private var nextID: UInt32 = 1

    func register(keyCode: Int, modifiers: Int, action: @escaping () -> Void) {
        installIfNeeded()
        let id = nextID
        nextID += 1
        actions[id] = action
        var ref: EventHotKeyRef?
        let hkID = EventHotKeyID(signature: OSType(0x574E5452), id: id) // 'WNTR'
        RegisterEventHotKey(UInt32(keyCode), UInt32(modifiers), hkID, GetApplicationEventTarget(), 0, &ref)
        refs.append(ref)
    }

    fileprivate func fire(_ id: UInt32) { actions[id]?() }

    private func installIfNeeded() {
        guard !installed else { return }
        installed = true
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
            var hkID = EventHotKeyID()
            GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                              nil, MemoryLayout<EventHotKeyID>.size, nil, &hkID)
            let id = hkID.id
            MainActor.assumeIsolated { HotKeyCenter.shared.fire(id) }
            return noErr
        }, 1, &spec, nil, nil)
    }
}

// MARK: - App delegate

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusBar: StatusBarController?
    private var adventTimer: Timer?

    func applicationDidFinishLaunching(_ notification: Notification) {
        _ = AppSettings.shared
        statusBar = StatusBarController()
        OverlayManager.shared.start()
        WallpaperManager.shared.apply()

        let mods = controlKey | optionKey
        HotKeyCenter.shared.register(keyCode: kVK_ANSI_D, modifiers: mods) { AppState.shared.decoMode.toggle() }
        HotKeyCenter.shared.register(keyCode: kVK_ANSI_S, modifiers: mods) { AppSettings.shared.snowEnabled.toggle() }
        HotKeyCenter.shared.register(keyCode: kVK_ANSI_B, modifiers: mods) { SnowWorld.shared.startBlizzard() }
        HotKeyCenter.shared.register(keyCode: kVK_ANSI_P, modifiers: mods) { PlowController.shared.callNow() }

        DebugTools.setUpFromLaunchArguments()
        Updater.shared.start()
        ClaudeUsage.shared.start()
        SystemLoad.shared.start()

        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { AdventStore.shared.remindIfNeeded() }
        adventTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { _ in
            MainActor.assumeIsolated { AdventStore.shared.remindIfNeeded() }
        }

        if !UserDefaults.standard.bool(forKey: "welcomed") {
            UserDefaults.standard.set(true, forKey: "welcomed")
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                let s = NSScreen.main?.frame ?? .zero
                DecorationStore.shared.say(L("welcome.mac"),
                                           at: CGPoint(x: s.midX, y: s.midY + 120), ttl: 7)
            }
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        DecorationPersistence.shared.save()
    }
}
