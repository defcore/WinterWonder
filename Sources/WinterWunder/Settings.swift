import AppKit
import Combine
import ServiceManagement

/// Modifier combination that activates the snow shovel while the mouse moves.
enum ShovelModifier: String, CaseIterable, Identifiable {
    case option, control, shiftOption

    var id: String { rawValue }

    var label: String {
        switch self {
        case .option: return "⌥ Option"
        case .control: return "⌃ Control"
        case .shiftOption: return "⇧⌥ Shift + Option"
        }
    }

    func isActive(_ flags: NSEvent.ModifierFlags) -> Bool {
        let f = flags.intersection([.option, .control, .shift, .command])
        switch self {
        case .option: return f == [.option]
        case .control: return f == [.control]
        case .shiftOption: return f == [.shift, .option]
        }
    }
}

enum LightMode: String, CaseIterable, Identifiable {
    case steady, twinkle, chase, pulse, disco, broken

    var id: String { rawValue }

    var label: String { L("light.\(rawValue)") }
}

enum LightPalette: String, CaseIterable, Identifiable {
    case classic, warm, rainbow, ice

    var id: String { rawValue }

    var label: String { L("palette.\(rawValue)") }

    var colors: [NSColor] {
        switch self {
        case .classic:
            return [NSColor(red: 1, green: 0.15, blue: 0.15, alpha: 1),
                    NSColor(red: 0.1, green: 0.9, blue: 0.3, alpha: 1),
                    NSColor(red: 1, green: 0.8, blue: 0.2, alpha: 1),
                    NSColor(red: 0.2, green: 0.5, blue: 1, alpha: 1)]
        case .warm:
            return [NSColor(red: 1, green: 0.85, blue: 0.55, alpha: 1),
                    NSColor(red: 1, green: 0.78, blue: 0.45, alpha: 1)]
        case .rainbow:
            return [NSColor.systemRed, NSColor.systemOrange, NSColor.systemYellow,
                    NSColor.systemGreen, NSColor.systemTeal, NSColor.systemBlue,
                    NSColor.systemPurple, NSColor.systemPink]
        case .ice:
            return [NSColor(red: 0.6, green: 0.85, blue: 1, alpha: 1),
                    NSColor.white,
                    NSColor(red: 0.3, green: 0.6, blue: 1, alpha: 1)]
        }
    }
}

enum SantaFrequency: String, CaseIterable, Identifiable {
    case off, rare, often

    var id: String { rawValue }

    var label: String { L("santa.\(rawValue)") }

    /// Mean seconds between flights.
    var meanInterval: TimeInterval? {
        switch self {
        case .off: return nil
        case .rare: return 15 * 60
        case .often: return 3 * 60
        }
    }
}

/// Persistent user settings. Read directly by the simulation every frame.
@MainActor
final class AppSettings: ObservableObject {
    static let shared = AppSettings()

    private let d = UserDefaults.standard

    @Published var snowEnabled: Bool { didSet { d.set(snowEnabled, forKey: "snowEnabled") } }
    @Published var intensity: Double { didSet { d.set(intensity, forKey: "intensity") } }
    @Published var flakeSize: Double { didSet { d.set(flakeSize, forKey: "flakeSize") } }
    @Published var wind: Double { didSet { d.set(wind, forKey: "wind") } }
    @Published var gusts: Bool { didSet { d.set(gusts, forKey: "gusts") } }
    @Published var accumulation: Double { didSet { d.set(accumulation, forKey: "accumulation") } }
    @Published var maxPile: Double { didSet { d.set(maxPile, forKey: "maxPile") } }
    @Published var melt: Double { didSet { d.set(melt, forKey: "melt") } }
    @Published var pileOnWindows: Bool { didSet { d.set(pileOnWindows, forKey: "pileOnWindows") } }
    @Published var pileOnGround: Bool { didSet { d.set(pileOnGround, forKey: "pileOnGround") } }
    @Published var shakeOff: Bool { didSet { d.set(shakeOff, forKey: "shakeOff") } }
    @Published var mouseWind: Bool { didSet { d.set(mouseWind, forKey: "mouseWind") } }
    /// Windows are solid for falling snow: flakes bounce off their sides instead of drifting over them.
    @Published var outsideWindows: Bool { didSet { d.set(outsideWindows, forKey: "outsideWindows") } }
    @Published var shovelModifier: ShovelModifier { didSet { d.set(shovelModifier.rawValue, forKey: "shovelModifier") } }

    @Published var lightMode: LightMode { didSet { d.set(lightMode.rawValue, forKey: "lightMode") } }
    @Published var lightPalette: LightPalette { didSet { d.set(lightPalette.rawValue, forKey: "lightPalette") } }
    @Published var lightBrightness: Double { didSet { d.set(lightBrightness, forKey: "lightBrightness") } }
    @Published var lightSpeed: Double { didSet { d.set(lightSpeed, forKey: "lightSpeed") } }

    @Published var windowHats: Bool { didSet { d.set(windowHats, forKey: "windowHats") } }
    @Published var santa: SantaFrequency { didSet { d.set(santa.rawValue, forKey: "santa") } }
    @Published var plow: SantaFrequency { didSet { d.set(plow.rawValue, forKey: "plow") } }
    @Published var sounds: Bool { didSet { d.set(sounds, forKey: "sounds") } }
    @Published var countdown: Bool { didSet { d.set(countdown, forKey: "countdown") } }
    @Published var usageSnow: Bool { didSet { d.set(usageSnow, forKey: "usageSnow") } }
    @Published var usageWindow: UsageWindow { didSet { d.set(usageWindow.rawValue, forKey: "usageWindow") } }
    @Published var usageMode: UsageMode { didSet { d.set(usageMode.rawValue, forKey: "usageMode") } }
    @Published var usageMin: Double { didSet { d.set(usageMin, forKey: "usageMin") } }
    @Published var usageMax: Double { didSet { d.set(usageMax, forKey: "usageMax") } }
    @Published var usageBlizzard: Bool { didSet { d.set(usageBlizzard, forKey: "usageBlizzard") } }
    @Published var loadSnow: Bool { didSet { d.set(loadSnow, forKey: "loadSnow") } }
    @Published var loadSource: LoadSource { didSet { d.set(loadSource.rawValue, forKey: "loadSource") } }
    @Published var loadMin: Double { didSet { d.set(loadMin, forKey: "loadMin") } }
    @Published var loadMax: Double { didSet { d.set(loadMax, forKey: "loadMax") } }
    @Published var loadBlizzard: Bool { didSet { d.set(loadBlizzard, forKey: "loadBlizzard") } }
    @Published var autoUpdate: Bool { didSet { d.set(autoUpdate, forKey: "autoUpdate") } }
    @Published var highFrameRate: Bool { didSet { d.set(highFrameRate, forKey: "highFrameRate") } }
    @Published var wallpaper: WallpaperScene {
        didSet {
            d.set(wallpaper.rawValue, forKey: "wallpaper")
            if wallpaper == .daily, oldValue != .off, oldValue != .daily { d.set(oldValue.rawValue, forKey: "lastScene") }
            if wallpaper != .off { d.set(wallpaper.rawValue, forKey: "lastWallpaper") }
            WallpaperManager.shared.apply()
        }
    }

    /// Turns the live wallpaper off, or back on with the scene used last (daily random at first).
    func toggleWallpaper() {
        if wallpaper != .off {
            wallpaper = .off
        } else {
            wallpaper = d.string(forKey: "lastWallpaper").flatMap(WallpaperScene.init(rawValue:)) ?? .daily
        }
    }

    /// Switches between a random scene per day and the scene that was picked before.
    func setDailyWallpaper(_ daily: Bool) {
        wallpaper = daily ? .daily : d.string(forKey: "lastScene").flatMap(WallpaperScene.init(rawValue:)) ?? .ski
    }

    @Published var wallpaperTime: WallpaperTime {
        didSet {
            d.set(wallpaperTime.rawValue, forKey: "wallpaperTime")
            WallpaperManager.shared.apply()
        }
    }
    /// Size of the scenery around the desktop icons (1 = as before, 0.5...2).
    @Published var wallpaperScale: Double {
        didSet {
            d.set(wallpaperScale, forKey: "wallpaperScale")
            WallpaperManager.shared.apply()
        }
    }
    /// Icons close to each other share one connected patch of scenery.
    @Published var wallpaperMerge: Bool {
        didSet {
            d.set(wallpaperMerge, forKey: "wallpaperMerge")
            WallpaperManager.shared.apply()
        }
    }
    /// The icon names stay free of scenery: it grows only under the icon pictures.
    @Published var wallpaperClearLabels: Bool {
        didSet {
            d.set(wallpaperClearLabels, forKey: "wallpaperClearLabels")
            WallpaperManager.shared.apply()
        }
    }
    @Published var language: String {
        didSet {
            d.set(language, forKey: "language")
            L10n.apply(setting: language)
        }
    }

    @Published var launchAtLogin: Bool {
        didSet {
            guard launchAtLogin != (SMAppService.mainApp.status == .enabled) else { return }
            do {
                if launchAtLogin { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
            } catch {
                NSLog("WinterWunder: launch at login failed: \(error)")
            }
        }
    }

    private init() {
        d.register(defaults: [
            "snowEnabled": true, "intensity": 0.45, "flakeSize": 1.0, "wind": 0.1, "gusts": true,
            "accumulation": 1.0, "maxPile": 34.0, "melt": 0.15, "pileOnWindows": true,
            "pileOnGround": true, "shakeOff": true, "mouseWind": true, "outsideWindows": true,
            "shovelModifier": ShovelModifier.option.rawValue,
            "lightMode": LightMode.twinkle.rawValue, "lightPalette": LightPalette.classic.rawValue,
            "lightBrightness": 0.9, "lightSpeed": 0.5,
            "windowHats": false, "santa": SantaFrequency.rare.rawValue,
            "plow": SantaFrequency.rare.rawValue,
            "sounds": false, "countdown": true, "highFrameRate": true, "language": "auto",
            "autoUpdate": true,
            "usageSnow": false, "usageWindow": UsageWindow.fiveHour.rawValue, "usageMode": UsageMode.used.rawValue,
            "loadSnow": false, "loadSource": LoadSource.cpu.rawValue, "loadMin": 0.05, "loadMax": 1.0, "loadBlizzard": true,
            "usageMin": 0.05, "usageMax": 1.0, "usageBlizzard": true,
            "wallpaper": WallpaperScene.off.rawValue, "wallpaperTime": WallpaperTime.auto.rawValue,
            "wallpaperScale": 1.0, "wallpaperMerge": true, "wallpaperClearLabels": false,
        ])
        snowEnabled = d.bool(forKey: "snowEnabled")
        intensity = d.double(forKey: "intensity")
        flakeSize = d.double(forKey: "flakeSize")
        wind = d.double(forKey: "wind")
        gusts = d.bool(forKey: "gusts")
        accumulation = d.double(forKey: "accumulation")
        maxPile = d.double(forKey: "maxPile")
        melt = d.double(forKey: "melt")
        pileOnWindows = d.bool(forKey: "pileOnWindows")
        pileOnGround = d.bool(forKey: "pileOnGround")
        shakeOff = d.bool(forKey: "shakeOff")
        mouseWind = d.bool(forKey: "mouseWind")
        outsideWindows = d.bool(forKey: "outsideWindows")
        shovelModifier = ShovelModifier(rawValue: d.string(forKey: "shovelModifier") ?? "") ?? .option
        lightMode = LightMode(rawValue: d.string(forKey: "lightMode") ?? "") ?? .twinkle
        lightPalette = LightPalette(rawValue: d.string(forKey: "lightPalette") ?? "") ?? .classic
        lightBrightness = d.double(forKey: "lightBrightness")
        lightSpeed = d.double(forKey: "lightSpeed")
        windowHats = d.bool(forKey: "windowHats")
        santa = SantaFrequency(rawValue: d.string(forKey: "santa") ?? "") ?? .rare
        plow = SantaFrequency(rawValue: d.string(forKey: "plow") ?? "") ?? .rare
        sounds = d.bool(forKey: "sounds")
        countdown = d.bool(forKey: "countdown")
        autoUpdate = d.bool(forKey: "autoUpdate")
        loadSnow = d.bool(forKey: "loadSnow")
        loadSource = LoadSource(rawValue: d.string(forKey: "loadSource") ?? "") ?? .cpu
        loadMin = d.double(forKey: "loadMin")
        loadMax = d.double(forKey: "loadMax")
        loadBlizzard = d.bool(forKey: "loadBlizzard")
        usageSnow = d.bool(forKey: "usageSnow")
        usageWindow = UsageWindow(rawValue: d.string(forKey: "usageWindow") ?? "") ?? .fiveHour
        usageMode = UsageMode(rawValue: d.string(forKey: "usageMode") ?? "") ?? .used
        usageMin = d.double(forKey: "usageMin")
        usageMax = d.double(forKey: "usageMax")
        usageBlizzard = d.bool(forKey: "usageBlizzard")
        highFrameRate = d.bool(forKey: "highFrameRate")
        wallpaper = WallpaperScene(rawValue: d.string(forKey: "wallpaper") ?? "") ?? .off
        wallpaperTime = WallpaperTime(rawValue: d.string(forKey: "wallpaperTime") ?? "") ?? .auto
        wallpaperScale = d.double(forKey: "wallpaperScale")
        wallpaperMerge = d.bool(forKey: "wallpaperMerge")
        wallpaperClearLabels = d.bool(forKey: "wallpaperClearLabels")
        let lang = d.string(forKey: "language") ?? "auto"
        language = lang
        L10n.apply(setting: lang)
        launchAtLogin = SMAppService.mainApp.status == .enabled
    }
}

enum DecoTool: String, CaseIterable, Identifiable {
    case bauble, sticker, hat, lights, snowman, snowball, shovel, eraser

    var id: String { rawValue }

    var icon: String {
        switch self {
        case .bauble: return "🔴"
        case .sticker: return "⭐️"
        case .hat: return "🎅"
        case .lights: return "💡"
        case .snowman: return "⛄️"
        case .snowball: return "❄️"
        case .shovel: return "🪏"
        case .eraser: return "🧽"
        }
    }

    var label: String { L("tool.\(rawValue)") }

    var hint: String { L("hint.\(rawValue)") }
}

/// Runtime UI state (not persisted).
@MainActor
final class AppState: ObservableObject {
    static let shared = AppState()

    @Published var decoMode = false {
        didSet { if decoMode != oldValue { OverlayManager.shared.setDecoMode(decoMode) } }
    }
    @Published var tool: DecoTool = .bauble
    @Published var baubleColor = 0
    @Published var sticker = "⭐️"

    static let stickers = ["⭐️", "🔔", "🎁", "🎄", "🍬", "🍭", "🧦", "🦌", "🎅", "🤶", "🍪", "🕯️", "❄️", "☃️", "🎀", "🌟", "🧸", "🥨", "🐧", "🦉"]
}
