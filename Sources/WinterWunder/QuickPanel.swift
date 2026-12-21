import AppKit
import SwiftUI

// MARK: - Quick panel (menu bar popover)

/// The menu bar popover: large tiles for the things used every day, in the style of the macOS
/// Control Center. Every other option lives in the settings window ("All settings").
struct QuickPanelView: View {
    @ObservedObject var settings = AppSettings.shared
    @ObservedObject var state = AppState.shared
    @ObservedObject var advent = AdventStore.shared
    @ObservedObject var updater = Updater.shared
    var close: () -> Void = {}
    var openSettings: () -> Void = {}

    private let red = Color(red: 0.79, green: 0.20, blue: 0.23)
    private let green = Color(red: 0.14, green: 0.48, blue: 0.29)
    private let blue = Color(red: 0.23, green: 0.44, blue: 0.85)
    private let gold = Color(red: 0.96, green: 0.77, blue: 0.26)
    private let columns = [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]

    var body: some View {
        VStack(spacing: 10) {
            header
            if let offer = updateOffer {
                Button {
                    close()
                    updater.install()
                } label: {
                    Text(offer).frame(maxWidth: .infinity)
                }
                .controlSize(.large)
                .buttonStyle(.borderedProminent)
                .tint(.orange)
            }
            LazyVGrid(columns: columns, spacing: 10) {
                tile(icon: "snowflake", title: L("quick.snowfall"),
                     subtitle: settings.snowEnabled ? L("quick.on") : L("quick.off"),
                     dot: settings.snowEnabled ? Color.primary : Color.primary.opacity(0.15),
                     dotIcon: settings.snowEnabled ? AnyShapeStyle(.background) : AnyShapeStyle(.primary)) {
                    settings.snowEnabled.toggle()
                }
                tile(icon: "paintbrush.pointed.fill", title: L("action.decorate"), subtitle: L("quick.decorateSub"),
                     dot: Color.white.opacity(0.2), dotIcon: AnyShapeStyle(.white), fill: red, light: true) {
                    close()
                    state.decoMode = true
                }
                tile(icon: "calendar", title: L("quick.advent"),
                     subtitle: advent.pending.map { L("quick.adventDoor", $0) } ?? L("quick.adventOpen"),
                     subtitleColor: advent.pending == nil ? nil : gold,
                     dot: green, dotIcon: AnyShapeStyle(.white)) {
                    close()
                    AdventWindow.shared.show()
                }
                tile(icon: "cloud.snow.fill", title: L("quick.blizzard"), subtitle: L("quick.blizzardSub"),
                     dot: blue, dotIcon: AnyShapeStyle(.white)) {
                    SnowWorld.shared.startBlizzard()
                }
            }
            sliders
            HStack {
                round("wind", L("quick.clearSnow")) { SnowWorld.shared.clearAllSnow() }
                Spacer()
                round("trash", L("quick.clearDeco")) { DecorationStore.shared.removeAll() }
                Spacer()
                round("gift", L("quick.santa")) { SantaController.shared.callNow() }
                Spacer()
                round("truck.box", L("quick.plow")) { PlowController.shared.callNow() }
            }
            .padding(.horizontal, 6)
            LazyVGrid(columns: columns, spacing: 10) {
                chip(L("quick.hats"), on: settings.windowHats,
                     subtitle: settings.windowHats ? L("quick.hatsOn") : L("quick.off")) {
                    settings.windowHats.toggle()
                }
                // Always on; a tap moves on to the next light pattern.
                chip(L("quick.lights"), on: true, subtitle: settings.lightMode.label) {
                    let all = LightMode.allCases
                    let next = ((all.firstIndex(of: settings.lightMode) ?? 0) + 1) % all.count
                    settings.lightMode = all[next]
                }
                chip(L("quick.wallpaper"), on: settings.wallpaper != .off, subtitle: wallpaperText) {
                    settings.toggleWallpaper()
                }
                chip(L("quick.sounds"), on: settings.sounds,
                     subtitle: settings.sounds ? L("quick.soundsOn") : L("quick.muted")) {
                    settings.sounds.toggle()
                }
            }
            HStack(spacing: 10) {
                Button {
                    close()
                    openSettings()
                } label: {
                    Label(L("quick.allSettings"), systemImage: "slider.horizontal.3")
                        .frame(maxWidth: .infinity, minHeight: 36)
                        .background(Color.primary.opacity(0.09), in: RoundedRectangle(cornerRadius: 12))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .keyboardShortcut(",", modifiers: .command)
                Button { NSApp.terminate(nil) } label: {
                    Image(systemName: "power")
                        .frame(width: 36, height: 36)
                        .background(Color.primary.opacity(0.09), in: RoundedRectangle(cornerRadius: 12))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .help(L("action.quit"))
                .accessibilityLabel(L("action.quit"))
            }
        }
        .padding(14)
        .frame(width: 340)
    }

    private var header: some View {
        HStack {
            Text("WinterWunder").font(.system(size: 15, weight: .bold))
            Spacer()
            if let pill = countdownPill {
                Text(pill)
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(Color.black.opacity(0.85))
                    .padding(.horizontal, 9).padding(.vertical, 3)
                    .background(gold, in: Capsule())
            }
        }
        .padding(.horizontal, 2)
    }

    private var sliders: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L("set.intensity")).font(.system(size: 12)).foregroundStyle(.secondary)
            Slider(value: $settings.intensity, in: 0...1)
            Text(L("set.wind")).font(.system(size: 12)).foregroundStyle(.secondary)
            Slider(value: $settings.wind, in: -1...1)
        }
        .tint(.primary)
        .padding(.horizontal, 14).padding(.vertical, 12)
        .background(Color.primary.opacity(0.09), in: RoundedRectangle(cornerRadius: 16))
    }

    private var countdownPill: String? {
        let d = Countdown.daysUntilChristmasEve
        switch d {
        case 2...: return L("quick.days", d)
        case 1: return L("quick.tomorrow")
        case 0: return L("countdown.short.today")
        default: return L("quick.after")
        }
    }

    private var wallpaperText: String {
        switch settings.wallpaper {
        case .off: return L("quick.off")
        case .daily: return L("quick.wallpaperDaily")
        default: return settings.wallpaper.label
        }
    }

    /// Label of the update button while a newer version waits.
    private var updateOffer: String? {
        switch updater.state {
        case .ready(let v): return L("update.install", text: v)
        case .available(let v): return L("update.download", text: v)
        default: return nil
        }
    }

    /// A large tile with a round icon, a title and a status line.
    private func tile(icon: String, title: String, subtitle: String, subtitleColor: Color? = nil,
                      dot: Color, dotIcon: AnyShapeStyle, fill: Color? = nil, light: Bool = false,
                      action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: icon)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(dotIcon)
                    .frame(width: 32, height: 32)
                    .background(dot, in: Circle())
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.system(size: 13, weight: .semibold))
                    Text(subtitle)
                        .font(.system(size: 11))
                        .foregroundStyle(subtitleColor.map { AnyShapeStyle($0) }
                                         ?? (light ? AnyShapeStyle(Color.white.opacity(0.85)) : AnyShapeStyle(.secondary)))
                        .lineLimit(2)
                }
                Spacer(minLength: 0)
            }
            .foregroundStyle(light ? AnyShapeStyle(Color.white) : AnyShapeStyle(.primary))
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
            .background(fill.map { AnyShapeStyle($0) } ?? AnyShapeStyle(Color.primary.opacity(0.09)),
                        in: RoundedRectangle(cornerRadius: 16))
            .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
    }

    /// A small on/off tile; when on it turns light, like a Control Center toggle.
    private func chip(_ title: String, on: Bool, subtitle: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Circle().fill(on ? Color.green : Color.secondary).frame(width: 8, height: 8)
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.system(size: 12.5, weight: .semibold))
                    Text(subtitle).font(.system(size: 11)).opacity(0.75).lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .foregroundStyle(on ? AnyShapeStyle(.background) : AnyShapeStyle(.primary))
            .padding(.horizontal, 10)
            .frame(maxWidth: .infinity, minHeight: 50, alignment: .leading)
            .background(on ? Color.primary.opacity(0.92) : Color.primary.opacity(0.09), in: RoundedRectangle(cornerRadius: 16))
            .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    /// A round icon button with a caption below.
    private func round(_ icon: String, _ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 5) {
                Image(systemName: icon)
                    .font(.system(size: 15))
                    .frame(width: 46, height: 46)
                    .background(Color.primary.opacity(0.09), in: Circle())
                Text(title).font(.system(size: 11)).foregroundStyle(.secondary)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Settings window

/// All options in a window of their own, opened from the quick panel.
@MainActor
final class SettingsWindow {
    static let shared = SettingsWindow()
    private var window: NSWindow?

    func show() {
        if window == nil {
            let w = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 360, height: 620),
                             styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
            w.isReleasedWhenClosed = false
            w.level = .floating
            w.contentView = NSHostingView(rootView: SettingsView())
            window = w
            w.center()
        }
        window?.title = "WinterWunder"
        NSApp.activate(ignoringOtherApps: true)
        window?.makeKeyAndOrderFront(nil)
    }
}
