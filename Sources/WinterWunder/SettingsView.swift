import SwiftUI

// Settings window content: areas in the sidebar, their options on the right, and a search across all areas.

/// One area of the settings window.
enum SettingsPane: String, CaseIterable, Identifiable {
    case snow, pile, lights, wallpaper, fun, auto, general

    var id: String { rawValue }

    var title: String { L("pane.\(rawValue)") }

    var icon: String {
        switch self {
        case .snow: return "snowflake"
        case .pile: return "mountain.2.fill"
        case .lights: return "lightbulb.fill"
        case .wallpaper: return "photo.fill"
        case .fun: return "gift.fill"
        case .auto: return "waveform.path.ecg"
        case .general: return "gearshape.fill"
        }
    }

    /// The mountains are wider than the other symbols.
    var iconSize: CGFloat { self == .pile ? 10 : 13 }

    var tint: Color {
        switch self {
        case .snow: return Color(red: 0.23, green: 0.44, blue: 0.85)
        case .pile: return Color(red: 0.30, green: 0.50, blue: 0.61)
        case .lights: return Color(red: 0.69, green: 0.42, blue: 0.0)
        case .wallpaper: return Color(red: 0.14, green: 0.53, blue: 0.29)
        case .fun: return Color(red: 0.79, green: 0.20, blue: 0.23)
        case .auto: return Color(red: 0.46, green: 0.31, blue: 0.72)
        case .general: return Color(red: 0.40, green: 0.44, blue: 0.51)
        }
    }
}

/// One line of options. A row that is not `usable` (its feature is off) is left out of its area;
/// the search finds it anyway, greyed out.
private struct SettingsRow: Identifiable {
    let id: String
    let searchText: String
    var usable = true
    let content: AnyView
}

/// A card with a heading.
private struct SettingsGroup: Identifiable {
    let pane: SettingsPane
    let title: String
    var rows: [SettingsRow]

    var id: String { "\(pane.rawValue)/\(title)" }
}

struct SettingsView: View {
    @ObservedObject var settings = AppSettings.shared
    @ObservedObject var updater = Updater.shared
    @ObservedObject var usage = ClaudeUsage.shared
    @ObservedObject var load = SystemLoad.shared
    @State private var pane: SettingsPane
    @State private var search = ""
    @Environment(\.colorScheme) private var colorScheme

    init(pane: SettingsPane = .snow) {
        _pane = State(initialValue: pane)
    }

    var body: some View {
        HStack(spacing: 0) {
            sidebar
            Divider().ignoresSafeArea()
            VStack(alignment: .leading, spacing: 0) {
                heading
                GeometryReader { area in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 18) {
                            ForEach(visibleGroups) { card($0) }
                        }
                        // Fixed width: an always visible scroll bar takes its space from the right margin, not from the cards.
                        .frame(width: max(0, area.size.width - 52))
                        .padding(.leading, 26).padding(.top, 4).padding(.bottom, 26)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                // Every area starts at its top.
                .id(query.isEmpty ? pane.rawValue : "search")
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
        .frame(minWidth: 780, maxWidth: .infinity, minHeight: 480, maxHeight: .infinity)
        .background(Color(nsColor: .windowBackgroundColor).ignoresSafeArea())
    }

    // MARK: Sidebar

    private var sidebar: some View {
        VStack(alignment: .leading, spacing: 3) {
            TextField(L("settings.search"), text: $search)
                .textFieldStyle(.roundedBorder)
                .controlSize(.large)
                .padding(.bottom, 8)
            ForEach(SettingsPane.allCases) { sidebarButton($0) }
            Spacer(minLength: 12)
            HStack {
                Text(Countdown.pillText).font(.system(size: 12)).foregroundStyle(.secondary)
                Spacer()
                Button(L("settings.quit")) { NSApp.terminate(nil) }
            }
            .padding(.leading, 8)
        }
        .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 14)
        .frame(width: 224)
        .background(Color.primary.opacity(0.06).ignoresSafeArea())
    }

    private func sidebarButton(_ item: SettingsPane) -> some View {
        let selected = query.isEmpty && item == pane
        return Button {
            pane = item
            search = ""
        } label: {
            HStack(spacing: 10) {
                Image(systemName: item.icon)
                    .font(.system(size: item.iconSize, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 28, height: 28)
                    .background(item.tint, in: RoundedRectangle(cornerRadius: 7))
                Text(item.title).fontWeight(selected ? .semibold : .regular)
                Spacer(minLength: 0)
            }
            .foregroundStyle(selected ? Color.white : Color.primary)
            .padding(.horizontal, 8).padding(.vertical, 6)
            .background(selected ? Color.accentColor : Color.clear, in: RoundedRectangle(cornerRadius: 9))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    // MARK: Content

    private var heading: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(query.isEmpty ? pane.title : L("settings.results")).font(.system(size: 22, weight: .bold))
            Text(statusText).foregroundStyle(.secondary)
        }
        .padding(.horizontal, 26).padding(.top, 2).padding(.bottom, 14)
    }

    /// One line under the title that sums up the area's current state.
    private var statusText: String {
        let off = L("quick.off")
        guard query.isEmpty else { return visibleGroups.isEmpty ? L("settings.noResults") : " " }
        switch pane {
        case .snow:
            return settings.snowEnabled ? "\(L("set.intensity")) \(percent(settings.intensity))" : off
        case .pile:
            return settings.pileOnWindows || settings.pileOnGround ? "\(L("set.maxPile")) \(pixels(settings.maxPile))" : off
        case .lights:
            return "\(settings.lightMode.label), \(settings.lightPalette.label)"
        case .wallpaper:
            switch settings.wallpaper {
            case .off: return off
            case .daily: return L("quick.wallpaperDaily")
            default: return settings.wallpaper.name
            }
        case .fun:
            var active: [String] = []
            if settings.santa != .off { active.append(L("quick.santa")) }
            if settings.plow != .off { active.append(L("quick.plow")) }
            if settings.windowHats { active.append(L("quick.hats")) }
            if settings.sounds { active.append(L("quick.sounds")) }
            return active.isEmpty ? off : active.joined(separator: ", ")
        case .auto:
            var active: [String] = []
            if settings.loadSnow { active.append(L("set.loadSnow")) }
            if settings.usageSnow { active.append(L("set.usageSnow")) }
            return active.isEmpty ? off : active.joined(separator: ", ")
        case .general:
            return updateStatus
        }
    }

    private func card(_ group: SettingsGroup) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(query.isEmpty ? group.title : "\(group.pane.title) › \(group.title)")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(.secondary)
                .padding(.leading, 2)
            VStack(alignment: .leading, spacing: 0) {
                ForEach(group.rows) { row in
                    row.content
                        .disabled(!row.usable)
                        .opacity(row.usable ? 1 : 0.5)
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, minHeight: 42, alignment: .leading)
                }
            }
            .padding(.horizontal, 14).padding(.vertical, 3)
            .background(colorScheme == .dark ? Color.white.opacity(0.06) : Color.white, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.primary.opacity(0.09)))
        }
    }

    // MARK: Search

    private var query: String { search.trimmingCharacters(in: .whitespaces) }

    private func matches(_ text: String) -> Bool {
        text.range(of: query, options: [.caseInsensitive, .diacriticInsensitive]) != nil
    }

    /// The usable rows of the open area, or every row that matches the search text.
    private var visibleGroups: [SettingsGroup] {
        let searching = !query.isEmpty
        let source = searching ? SettingsPane.allCases.flatMap { groups(for: $0) } : groups(for: pane)
        return source.compactMap { group in
            var visible = group
            if searching {
                if !matches("\(group.pane.title) \(group.title)") { visible.rows = group.rows.filter { matches($0.searchText) } }
            } else {
                visible.rows = group.rows.filter(\.usable)
            }
            return visible.rows.isEmpty ? nil : visible
        }
    }

    // MARK: Areas

    private func groups(for pane: SettingsPane) -> [SettingsGroup] {
        switch pane {
        case .snow: return snowGroups
        case .pile: return pileGroups
        case .lights: return lightGroups
        case .wallpaper: return wallpaperGroups
        case .fun: return funGroups
        case .auto: return [loadGroup, usageGroup]
        case .general: return generalGroups
        }
    }

    private var snowGroups: [SettingsGroup] {
        let on = settings.snowEnabled
        return [
            SettingsGroup(pane: .snow, title: L("group.flakes"), rows: [
                toggle("set.snowEnabled", $settings.snowEnabled),
                slider("set.intensity", $settings.intensity, 0...1, percent, usable: on),
                slider("set.flakeSize", $settings.flakeSize, 0.5...2, factor, usable: on),
            ]),
            SettingsGroup(pane: .snow, title: L("group.wind"), rows: [
                slider("set.wind", $settings.wind, -1...1, windText),
                toggle("set.gusts", $settings.gusts),
                toggle("set.mouseWind", $settings.mouseWind),
                toggle("set.outsideWindows", $settings.outsideWindows),
            ]),
        ]
    }

    private var pileGroups: [SettingsGroup] {
        [
            SettingsGroup(pane: .pile, title: L("group.pile"), rows: [
                toggle("set.pileOnWindows", $settings.pileOnWindows),
                toggle("set.pileOnGround.mac", $settings.pileOnGround),
                slider("set.maxPile", $settings.maxPile, 8...90, pixels),
                slider("set.accumulation", $settings.accumulation, 0.2...4, factor),
                slider("set.melt", $settings.melt, 0...1, percent),
            ]),
            SettingsGroup(pane: .pile, title: L("group.clear"), rows: [
                toggle("set.shakeOff", $settings.shakeOff),
                row("set.shovelKey", search: "\(L("set.shovelNote")) \(labels(ShovelModifier.allCases, \.label))") {
                    HStack(spacing: 14) {
                        label(L("set.shovelKey"), hint: L("set.shovelNote"))
                        ChoiceGrid(options: ShovelModifier.allCases, selection: $settings.shovelModifier, title: \.label)
                            .fixedSize()
                    }
                },
            ]),
        ]
    }

    private var lightGroups: [SettingsGroup] {
        [
            SettingsGroup(pane: .lights, title: L("group.lightMode"), rows: [
                row("group.lightMode", search: labels(LightMode.allCases, \.label)) {
                    ChoiceGrid(options: LightMode.allCases, selection: $settings.lightMode, columns: 3, title: \.label)
                },
            ]),
            SettingsGroup(pane: .lights, title: L("group.lightLook"), rows: [
                row("set.lightPalette", search: labels(LightPalette.allCases, \.label)) {
                    ChoiceGrid(options: LightPalette.allCases, selection: $settings.lightPalette, columns: 2,
                               title: \.label, dots: { $0.colors.prefix(4).map { Color(nsColor: $0) } })
                },
                slider("set.lightBrightness", $settings.lightBrightness, 0.1...1, percent),
                slider("set.lightSpeed", $settings.lightSpeed, 0...1, percent),
            ]),
        ]
    }

    private var wallpaperGroups: [SettingsGroup] {
        let on = settings.wallpaper != .off
        let isOn = Binding(get: { settings.wallpaper != .off }, set: { _ in settings.toggleWallpaper() })
        let daily = Binding(get: { settings.wallpaper == .daily }, set: { settings.setDailyWallpaper($0) })
        var general = [toggle("set.wallpaperOn", isOn, hint: L("wallpaper.note"))]
        if on && !WallpaperManager.shared.hasAccess {
            general.append(row("wallpaper.permission.mac", search: L("action.grantAccess")) {
                HStack(spacing: 14) {
                    note(L("wallpaper.permission.mac"))
                    Button(L("action.grantAccess")) { WallpaperManager.shared.openAccessSettings() }
                }
            })
        }
        general.append(toggle("set.wallpaperDaily", daily, usable: on))
        return [
            SettingsGroup(pane: .wallpaper, title: L("group.desktop"), rows: general),
            SettingsGroup(pane: .wallpaper, title: L("group.scenesWinter"), rows: [scenes("group.scenesWinter", WallpaperScene.winterScenes)]),
            SettingsGroup(pane: .wallpaper, title: L("group.scenesOther"), rows: [scenes("group.scenesOther", WallpaperScene.otherScenes)]),
            SettingsGroup(pane: .wallpaper, title: L("set.wallpaperTime"), rows: [
                row("set.wallpaperTime", search: labels(WallpaperTime.allCases, \.label), usable: on) {
                    ChoiceGrid(options: WallpaperTime.allCases, selection: $settings.wallpaperTime, title: \.label)
                },
            ]),
            SettingsGroup(pane: .wallpaper, title: L("group.wallpaperShape"), rows: [
                slider("set.wallpaperScale", $settings.wallpaperScale, 0.5...2, factor, usable: on),
                toggle("set.wallpaperMerge", $settings.wallpaperMerge, usable: on),
                toggle("set.wallpaperClearLabels", $settings.wallpaperClearLabels, usable: on),
            ]),
        ]
    }

    private var funGroups: [SettingsGroup] {
        [
            SettingsGroup(pane: .fun, title: L("group.visitors"), rows: [
                visitor("set.santa", $settings.santa, call: L("action.callSanta")) { SantaController.shared.callNow() },
                visitor("set.plow", $settings.plow, call: L("action.callPlow")) { PlowController.shared.callNow() },
            ]),
            SettingsGroup(pane: .fun, title: L("group.mood"), rows: [
                toggle("set.windowHats", $settings.windowHats),
                toggle("set.sounds", $settings.sounds),
                toggle("set.countdown", $settings.countdown),
            ]),
        ]
    }

    private var loadGroup: SettingsGroup {
        let on = settings.loadSnow
        return SettingsGroup(pane: .auto, title: L("group.load"), rows: [
            toggle("set.loadSnow", $settings.loadSnow, hint: load.statusText),
            menu("set.loadSource", $settings.loadSource, LoadSource.allCases, title: \.label, usable: on),
            slider("set.usageMin", id: "loadMin", $settings.loadMin, 0...1, percent, usable: on),
            slider("set.usageMax", id: "loadMax", $settings.loadMax, 0...1, percent, usable: on),
            toggle("set.loadBlizzard", $settings.loadBlizzard, usable: on),
        ])
    }

    private var usageGroup: SettingsGroup {
        let on = settings.usageSnow
        return SettingsGroup(pane: .auto, title: L("group.usage"), rows: [
            toggle("set.usageSnow", $settings.usageSnow, hint: L("experimental.note")),
            menu("set.usageWindow", $settings.usageWindow, UsageWindow.allCases, title: \.label, usable: on),
            menu("set.usageMode", $settings.usageMode, UsageMode.allCases, title: \.label, usable: on),
            slider("set.usageMin", $settings.usageMin, 0...1, percent, usable: on),
            slider("set.usageMax", $settings.usageMax, 0...1, percent, usable: on),
            toggle("set.usageBlizzard", $settings.usageBlizzard, usable: on),
            row("action.usageSetup", search: usage.statusText) {
                HStack(spacing: 14) {
                    note(usage.statusText)
                    if !usage.hasData {
                        Button(L("action.usageSetup")) { NSWorkspace.shared.open(ClaudeUsage.setupURL) }
                    }
                }
            },
        ])
    }

    private var generalGroups: [SettingsGroup] {
        let frameRate = Binding(get: { settings.highFrameRate }, set: {
            settings.highFrameRate = $0
            OverlayManager.shared.applyFrameRate()
        })
        return [
            SettingsGroup(pane: .general, title: L("group.app"), rows: [
                toggle("set.launchAtLogin.mac", $settings.launchAtLogin),
                toggle("set.highFrameRate", frameRate),
                row("lang.label", search: "\(L("lang.auto")) Deutsch English Italiano") {
                    HStack(spacing: 14) {
                        label(L("lang.label"))
                        Picker(L("lang.label"), selection: $settings.language) {
                            Text(L("lang.auto")).tag("auto")
                            Text("Deutsch").tag("de")
                            Text("English").tag("en")
                            Text("Italiano").tag("it")
                        }
                        .labelsHidden()
                        .fixedSize()
                    }
                },
            ]),
            SettingsGroup(pane: .general, title: L("group.updates"), rows: [
                toggle("set.autoUpdate", $settings.autoUpdate),
                row("action.checkUpdate", search: updateStatus) {
                    HStack(spacing: 14) {
                        label(updateStatus)
                        Button(L("action.checkUpdate")) { Task { await updater.check(manual: true) } }
                            .disabled(updater.state == .checking || updater.currentVersion == nil)
                    }
                },
            ]),
            SettingsGroup(pane: .general, title: L("group.shortcuts"), rows: [
                row("set.shortcuts.mac") { note(L("set.shortcuts.mac")) },
            ]),
        ]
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

    // MARK: Rows

    /// The texts of all options for the search, one per line so that no match runs across two of them.
    private func labels<Option>(_ options: [Option], _ title: KeyPath<Option, String>) -> String {
        options.map { $0[keyPath: title] }.joined(separator: "\n")
    }

    /// A row found by its own text (`key`) and by `search`.
    private func row<Content: View>(_ key: String, search: String = "", usable: Bool = true,
                                    @ViewBuilder content: () -> Content) -> SettingsRow {
        SettingsRow(id: key, searchText: "\(L(key)) \(search)", usable: usable, content: AnyView(content()))
    }

    private func label(_ text: String, hint: String? = nil) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(text)
            if let hint { note(hint) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func note(_ text: String) -> some View {
        Text(text)
            .font(.system(size: 12))
            .foregroundStyle(.secondary)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func toggle(_ key: String, _ value: Binding<Bool>, hint: String? = nil, usable: Bool = true) -> SettingsRow {
        row(key, search: hint ?? "", usable: usable) {
            Toggle(isOn: value) { label(L(key), hint: hint) }
                .toggleStyle(.switch)
        }
    }

    /// `id` keeps rows apart that share a text.
    private func slider(_ key: String, id: String? = nil, _ value: Binding<Double>, _ range: ClosedRange<Double>,
                        _ format: (Double) -> String, usable: Bool = true) -> SettingsRow {
        let content = HStack(spacing: 14) {
            Text(L(key)).frame(width: 170, alignment: .leading)
            Slider(value: value, in: range) { Text(L(key)) }
                .labelsHidden()
            Text(format(value.wrappedValue))
                .font(.system(size: 12).monospacedDigit())
                .foregroundStyle(.secondary)
                .frame(width: 52, alignment: .trailing)
        }
        return SettingsRow(id: id ?? key, searchText: L(key), usable: usable, content: AnyView(content))
    }

    private func menu<Option: Hashable & Identifiable>(_ key: String, _ value: Binding<Option>, _ options: [Option],
                                                       title: KeyPath<Option, String>, usable: Bool = true) -> SettingsRow {
        row(key, search: labels(options, title), usable: usable) {
            HStack(spacing: 14) {
                label(L(key))
                Picker(L(key), selection: value) {
                    ForEach(options) { Text($0[keyPath: title]).tag($0) }
                }
                .labelsHidden()
                .fixedSize()
            }
        }
    }

    private func visitor(_ key: String, _ value: Binding<SantaFrequency>, call: String,
                         action: @escaping () -> Void) -> SettingsRow {
        row(key, search: "\(labels(SantaFrequency.allCases, \.label)) \(call)") {
            HStack(spacing: 14) {
                label(L(key))
                ChoiceGrid(options: SantaFrequency.allCases, selection: value, title: \.label)
                    .fixedSize()
                Button(call, action: action)
            }
        }
    }

    /// Pictures of the scenes; while searching only the ones that match, unless the heading does.
    /// They stay usable while the wallpaper is off: picking one turns it on.
    private func scenes(_ heading: String, _ all: [WallpaperScene]) -> SettingsRow {
        let showAll = query.isEmpty || matches("\(SettingsPane.wallpaper.title) \(L(heading))")
        let found = showAll ? all : all.filter { matches($0.name) }
        let content = LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 14, alignment: .top)], spacing: 14) {
            ForEach(found) { scene in
                SceneButton(scene: scene, selected: settings.wallpaper == scene) { settings.wallpaper = scene }
            }
        }
        .padding(.vertical, 5)
        return SettingsRow(id: heading, searchText: labels(all, \.name),
                           usable: settings.wallpaper != .off || !query.isEmpty, content: AnyView(content))
    }

    // MARK: Values

    private func percent(_ v: Double) -> String { "\(Int((v * 100).rounded())) %" }

    private func pixels(_ v: Double) -> String { "\(Int(v.rounded())) px" }

    private func factor(_ v: Double) -> String {
        v.formatted(.number.precision(.fractionLength(1)).locale(Locale(identifier: L10n.code))) + " ×"
    }

    private func windText(_ v: Double) -> String {
        abs(v) < 0.005 ? percent(0) : (v < 0 ? "← " : "→ ") + percent(abs(v))
    }
}

// MARK: - Option buttons

/// Buttons in a tray, one of them picked; like a segmented control, but it can have several lines.
private struct ChoiceGrid<Option: Hashable & Identifiable>: View {
    let options: [Option]
    @Binding var selection: Option
    var columns: Int?
    let title: KeyPath<Option, String>
    var dots: (Option) -> [Color] = { _ in [] }

    private var lines: [[Option]] {
        let width = columns ?? options.count
        return stride(from: 0, to: options.count, by: width).map { Array(options[$0..<min($0 + width, options.count)]) }
    }

    var body: some View {
        Grid(horizontalSpacing: 2, verticalSpacing: 2) {
            ForEach(lines.indices, id: \.self) { i in
                GridRow {
                    ForEach(lines[i]) { button($0) }
                }
            }
        }
        .padding(2)
        .background(Color.primary.opacity(0.09), in: RoundedRectangle(cornerRadius: 9))
    }

    private func button(_ option: Option) -> some View {
        let picked = option == selection
        let colors = dots(option)
        return Button { selection = option } label: {
            HStack(spacing: 7) {
                if !colors.isEmpty {
                    HStack(spacing: 3) {
                        ForEach(colors.indices, id: \.self) { i in
                            Circle().fill(colors[i])
                                .overlay(Circle().strokeBorder(Color.black.opacity(0.25)))
                                .frame(width: 9, height: 9)
                        }
                    }
                }
                // The hidden bold text reserves its width, so picking an option does not move the others.
                ZStack {
                    Text(option[keyPath: title]).fontWeight(.semibold).hidden()
                    Text(option[keyPath: title]).fontWeight(picked ? .semibold : .regular)
                }
                .font(.system(size: 12.5))
                .lineLimit(1)
                .minimumScaleFactor(0.85)
            }
            .foregroundStyle(picked ? Color.black.opacity(0.85) : Color.primary)
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 28)
            .background(picked ? Color.white : Color.clear, in: RoundedRectangle(cornerRadius: 7))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(picked ? .isSelected : [])
    }
}

/// Picture and name of a wallpaper scene. The pictures come from wallpaper/thumbs (copied by build.sh).
private struct SceneButton: View {
    let scene: WallpaperScene
    let selected: Bool
    let action: () -> Void

    @MainActor private static var cache: [WallpaperScene: NSImage] = [:]

    @MainActor private static func picture(_ scene: WallpaperScene) -> NSImage? {
        if let image = cache[scene] { return image }
        guard let url = Bundle.main.url(forResource: scene.rawValue, withExtension: "jpg", subdirectory: "thumbs"),
              let image = NSImage(contentsOf: url) else { return nil }
        cache[scene] = image
        return image
    }

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 7) {
                Color.primary.opacity(0.08)
                    .aspectRatio(1.6, contentMode: .fit)
                    .overlay {
                        if let image = Self.picture(scene) {
                            Image(nsImage: image).resizable().scaledToFill()
                        }
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 9))
                    .overlay {
                        RoundedRectangle(cornerRadius: 12)
                            .strokeBorder(selected ? Color.accentColor : Color.clear, lineWidth: 3)
                            .padding(-4)
                    }
                Text(scene.name)
                    .font(.system(size: 12.5, weight: selected ? .semibold : .regular))
                    .multilineTextAlignment(.leading)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
