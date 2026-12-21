import AppKit
import SwiftUI

// MARK: - Decoration toolbar

struct DecoToolbar: View {
    @ObservedObject var state = AppState.shared
    @ObservedObject var settings = AppSettings.shared
    @ObservedObject var advent = AdventStore.shared

    private let colors: [Color] = Tex.baubleColors.map { Color(nsColor: $0) }

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 4) {
                ForEach(DecoTool.allCases) { tool in
                    Button {
                        state.tool = tool
                    } label: {
                        VStack(spacing: 2) {
                            Text(tool.icon).font(.system(size: 22))
                            Text(tool.label).font(.system(size: 10, weight: .medium))
                        }
                        .frame(width: 62, height: 50)
                        .background(RoundedRectangle(cornerRadius: 10)
                            .fill(state.tool == tool ? Color.red.opacity(0.28) : Color.white.opacity(0.06)))
                        .overlay(RoundedRectangle(cornerRadius: 10)
                            .stroke(state.tool == tool ? Color.red.opacity(0.9) : .clear, lineWidth: 1.5))
                    }
                    .buttonStyle(.plain)
                }
                Divider().frame(height: 44)
                Button {
                    state.decoMode = false
                } label: {
                    VStack(spacing: 2) {
                        Text("✅").font(.system(size: 22))
                        Text(L("tool.done")).font(.system(size: 10, weight: .semibold))
                    }
                    .frame(width: 62, height: 50)
                }
                .buttonStyle(.plain)
                .keyboardShortcut(.escape, modifiers: [])
            }

            Group {
                switch state.tool {
                case .bauble:
                    HStack(spacing: 8) {
                        ForEach(colors.indices, id: \.self) { i in
                            Circle()
                                .fill(colors[i].gradient)
                                .frame(width: 22, height: 22)
                                .overlay(Circle().stroke(Color.white, lineWidth: state.baubleColor == i ? 2.5 : 0))
                                .onTapGesture { state.baubleColor = i }
                        }
                    }
                case .sticker:
                    // Base stickers plus the ones unlocked in the advent calendar, in rows of 14.
                    LazyVGrid(columns: Array(repeating: GridItem(.fixed(28), spacing: 2), count: 14), spacing: 2) {
                        ForEach(AppState.stickers + advent.unlockedStickers, id: \.self) { e in
                            Text(e)
                                .font(.system(size: 20))
                                .padding(3)
                                .background(RoundedRectangle(cornerRadius: 6)
                                    .fill(state.sticker == e ? Color.white.opacity(0.25) : .clear))
                                .onTapGesture { state.sticker = e }
                        }
                    }
                default:
                    EmptyView()
                }
            }
            // Room for two sticker rows, so the panel keeps its size when switching tools.
            .frame(minHeight: 62)
            Text(state.tool.hint + "  ·  " + L("hint.suffix"))
                .font(.system(size: 11))
                .foregroundStyle(.secondary)
        }
        .padding(12)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(Color.white.opacity(0.15)))
        .fixedSize()
    }
}

// MARK: - Settings popover

struct SettingsView: View {
    @ObservedObject var settings = AppSettings.shared
    @ObservedObject var state = AppState.shared
    @ObservedObject var advent = AdventStore.shared
    @ObservedObject var updater = Updater.shared
    @ObservedObject var usage = ClaudeUsage.shared
    @ObservedObject var load = SystemLoad.shared
    var close: () -> Void = {}
    /// Debug rendering uses `false` because ImageRenderer cannot draw ScrollView contents.
    var scrollable = true

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            if scrollable {
                ScrollView { content }
            } else {
                content
            }
        }
        .frame(width: 360, height: scrollable ? 620 : nil)
        .toggleStyle(.switch)
        .controlSize(.small)
    }

    private var content: some View {
                VStack(alignment: .leading, spacing: 14) {
                    actions
                    section(L("section.snow")) {
                        Toggle(L("set.snowEnabled"), isOn: $settings.snowEnabled)
                        slider(L("set.intensity"), $settings.intensity, 0...1)
                        slider(L("set.flakeSize"), $settings.flakeSize, 0.5...2)
                        slider(L("set.wind"), $settings.wind, -1...1)
                        Toggle(L("set.gusts"), isOn: $settings.gusts)
                        Toggle(L("set.mouseWind"), isOn: $settings.mouseWind)
                        Toggle(L("set.outsideWindows"), isOn: $settings.outsideWindows)
                    }
                    section(L("section.load")) {
                        Toggle(L("set.loadSnow"), isOn: $settings.loadSnow)
                        Picker(L("set.loadSource"), selection: $settings.loadSource) {
                            ForEach(LoadSource.allCases) { Text($0.label).tag($0) }
                        }
                        slider(L("set.usageMin"), $settings.loadMin, 0...1)
                        slider(L("set.usageMax"), $settings.loadMax, 0...1)
                        Toggle(L("set.loadBlizzard"), isOn: $settings.loadBlizzard)
                        Text(load.statusText).font(.caption).foregroundStyle(.secondary)
                    }
                    section(L("section.pile")) {
                        Toggle(L("set.pileOnWindows"), isOn: $settings.pileOnWindows)
                        Toggle(L("set.pileOnGround.mac"), isOn: $settings.pileOnGround)
                        slider(L("set.accumulation"), $settings.accumulation, 0.2...4)
                        slider(L("set.maxPile"), $settings.maxPile, 8...90)
                        slider(L("set.melt"), $settings.melt, 0...1)
                        Toggle(L("set.shakeOff"), isOn: $settings.shakeOff)
                    }
                    section(L("section.shovel")) {
                        Picker(L("set.shovelKey"), selection: $settings.shovelModifier) {
                            ForEach(ShovelModifier.allCases) { Text($0.label).tag($0) }
                        }
                        Text(L("set.shovelNote"))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    section(L("section.lights")) {
                        Picker(L("set.lightMode"), selection: $settings.lightMode) {
                            ForEach(LightMode.allCases) { Text($0.label).tag($0) }
                        }
                        Picker(L("set.lightPalette"), selection: $settings.lightPalette) {
                            ForEach(LightPalette.allCases) { Text($0.label).tag($0) }
                        }
                        slider(L("set.lightBrightness"), $settings.lightBrightness, 0.1...1)
                        slider(L("set.lightSpeed"), $settings.lightSpeed, 0...1)
                    }
                    section(L("section.fun")) {
                        Toggle(L("set.windowHats"), isOn: $settings.windowHats)
                        HStack {
                            Picker(L("set.santa"), selection: $settings.santa) {
                                ForEach(SantaFrequency.allCases) { Text($0.label).tag($0) }
                            }
                            Button(L("action.callSanta")) { SantaController.shared.callNow() }
                        }
                        HStack {
                            Picker(L("set.plow"), selection: $settings.plow) {
                                ForEach(SantaFrequency.allCases) { Text($0.label).tag($0) }
                            }
                            Button(L("action.callPlow")) { PlowController.shared.callNow() }
                        }
                        Toggle(L("set.sounds"), isOn: $settings.sounds)
                        Toggle(L("set.countdown"), isOn: $settings.countdown)
                    }
                    section(L("section.wallpaper")) {
                        Picker(L("set.wallpaper"), selection: $settings.wallpaper) {
                            ForEach(WallpaperScene.allCases) { Text($0.label).tag($0) }
                        }
                        Picker(L("set.wallpaperTime"), selection: $settings.wallpaperTime) {
                            ForEach(WallpaperTime.allCases) { Text($0.label).tag($0) }
                        }
                        slider(L("set.wallpaperScale"), $settings.wallpaperScale, 0.5...2)
                        Toggle(L("set.wallpaperMerge"), isOn: $settings.wallpaperMerge)
                        Text(L("wallpaper.note")).font(.caption).foregroundStyle(.secondary)
                        if settings.wallpaper != .off && !WallpaperManager.shared.hasAccess {
                            HStack {
                                Text(L("wallpaper.permission.mac")).font(.caption).foregroundStyle(.secondary)
                                Spacer()
                                Button(L("action.grantAccess")) { WallpaperManager.shared.openAccessSettings() }
                            }
                        }
                    }
                    section(L("section.system")) {
                        Toggle(L("set.highFrameRate"), isOn: $settings.highFrameRate)
                            .onChange(of: settings.highFrameRate) { _, _ in OverlayManager.shared.applyFrameRate() }
                        Toggle(L("set.launchAtLogin.mac"), isOn: $settings.launchAtLogin)
                        Picker(L("lang.label"), selection: $settings.language) {
                            Text(L("lang.auto")).tag("auto")
                            Text("Deutsch").tag("de")
                            Text("English").tag("en")
                            Text("Italiano").tag("it")
                        }
                        Text(L("set.shortcuts.mac"))
                            .font(.caption).foregroundStyle(.secondary)
                        Toggle(L("set.autoUpdate"), isOn: $settings.autoUpdate)
                        HStack {
                            Text(updateStatus).font(.caption).foregroundStyle(.secondary)
                            Spacer()
                            Button(L("action.checkUpdate")) { Task { await updater.check(manual: true) } }
                                .disabled(updater.state == .checking || updater.currentVersion == nil)
                        }
                    }
                    section(L("section.experimental")) {
                        Text(L("experimental.note")).font(.caption).foregroundStyle(.secondary)
                        Toggle(L("set.usageSnow"), isOn: $settings.usageSnow)
                        Picker(L("set.usageWindow"), selection: $settings.usageWindow) {
                            ForEach(UsageWindow.allCases) { Text($0.label).tag($0) }
                        }
                        Picker(L("set.usageMode"), selection: $settings.usageMode) {
                            ForEach(UsageMode.allCases) { Text($0.label).tag($0) }
                        }
                        slider(L("set.usageMin"), $settings.usageMin, 0...1)
                        slider(L("set.usageMax"), $settings.usageMax, 0...1)
                        Toggle(L("set.usageBlizzard"), isOn: $settings.usageBlizzard)
                        HStack {
                            Text(usage.statusText).font(.caption).foregroundStyle(.secondary)
                            Spacer()
                            if !usage.hasData {
                                Button(L("action.usageSetup")) { NSWorkspace.shared.open(ClaudeUsage.setupURL) }
                            }
                        }
                    }
                    HStack {
                        Spacer()
                        Button(L("action.quit")) { NSApp.terminate(nil) }
                    }
                }
                .padding(14)
    }

    private var header: some View {
        HStack(spacing: 10) {
            Text("☃️").font(.system(size: 32))
            VStack(alignment: .leading, spacing: 2) {
                Text("WinterWunder").font(.system(size: 17, weight: .bold, design: .rounded))
                Text(Countdown.longText).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
        }
        .padding(14)
        .background(LinearGradient(colors: [Color.red.opacity(0.25), Color.green.opacity(0.18)], startPoint: .leading, endPoint: .trailing))
    }

    private var updateStatus: String {
        let current = updater.currentVersion ?? "–"
        switch updater.state {
        case .idle: return L("update.current", text: current)
        case .checking: return L("update.checking")
        case .upToDate: return L("update.upToDate", text: current)
        case .failed: return L("update.failed")
        case .downloading(let v): return L("update.downloading", text: v)
        case .ready(let v), .available(let v): return L("update.current", text: current) + " → " + v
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

    private var actions: some View {
        VStack(spacing: 8) {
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
            Button {
                close()
                state.decoMode = true
            } label: {
                Label(L("action.decorate"), systemImage: "paintbrush.pointed.fill")
                    .frame(maxWidth: .infinity)
            }
            .controlSize(.large)
            .buttonStyle(.borderedProminent)
            .tint(.red)
            Button {
                close()
                AdventWindow.shared.show()
            } label: {
                HStack(spacing: 6) {
                    Text(L("action.advent"))
                    if let p = advent.pending {
                        Text("· " + L("advent.badge", p)).foregroundStyle(.yellow)
                    }
                }
                .frame(maxWidth: .infinity)
            }
            .controlSize(.large)
            .buttonStyle(.bordered)
            .tint(.green)
            HStack(spacing: 8) {
                Button { SnowWorld.shared.startBlizzard() } label: {
                    Text(L("action.blizzard")).frame(maxWidth: .infinity)
                }
                Button { SnowWorld.shared.clearAllSnow() } label: {
                    Text(L("action.clearSnow")).frame(maxWidth: .infinity)
                }
                Button { DecorationStore.shared.removeAll() } label: {
                    Text(L("action.clearDeco")).frame(maxWidth: .infinity)
                }
            }
            .controlSize(.regular)
        }
    }

    private func section<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.system(size: 13, weight: .semibold))
            VStack(alignment: .leading, spacing: 7) { content() }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 10).fill(Color.primary.opacity(0.05)))
        }
    }

    private func slider(_ title: String, _ value: Binding<Double>, _ range: ClosedRange<Double>) -> some View {
        HStack {
            Text(title).frame(width: 120, alignment: .leading)
            Slider(value: value, in: range)
        }
    }
}

// MARK: - Countdown

enum Countdown {
    static var daysUntilChristmasEve: Int {
        let cal = Calendar.current
        let today = cal.startOfDay(for: Date())
        var comps = cal.dateComponents([.year], from: today)
        comps.month = 12
        comps.day = 24
        guard var eve = cal.date(from: comps) else { return 0 }
        if let after = cal.date(byAdding: .day, value: 2, to: eve), today > after {
            comps.year = (comps.year ?? 0) + 1
            eve = cal.date(from: comps) ?? eve
        }
        return cal.dateComponents([.day], from: today, to: eve).day ?? 0
    }

    static var shortText: String {
        let d = daysUntilChristmasEve
        if d > 0 { return "\(d)" }
        if d == 0 { return L("countdown.short.today") }
        return ""
    }

    static var longText: String {
        let d = daysUntilChristmasEve
        switch d {
        case 2...: return L("countdown.days", d)
        case 1: return L("countdown.tomorrow")
        case 0: return L("countdown.today")
        default: return L("countdown.after")
        }
    }
}
