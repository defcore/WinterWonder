import AppKit

/// Which Claude usage window drives the snowfall.
enum UsageWindow: String, CaseIterable, Identifiable {
    case fiveHour, sevenDay, max

    var id: String { rawValue }
    var label: String { L("usage.window.\(rawValue)") }
}

/// Whether more usage or more remaining usage means more snow.
enum UsageMode: String, CaseIterable, Identifiable {
    case used, left

    var id: String { rawValue }
    var label: String { L("usage.mode.\(rawValue)") }
}

/// Claude subscription usage (5-hour and weekly window), read from a file the Claude Code status line writes.
///
/// Claude Code passes `rate_limits` to the status line command on stdin; a status line that saves it to
/// `~/.claude/winterwunder-usage.json` (see "Claude usage" in the README) is all the setup there is.
/// Accepted shape, with or without the `rate_limits` wrapper:
///   {"rate_limits": {"five_hour": {"used_percentage": 23.5, "resets_at": 1738425600}, "seven_day": {...}}}
/// Debug: `-WWUsageFile <path>` reads another file.
@MainActor
final class ClaudeUsage: ObservableObject {
    static let shared = ClaudeUsage()

    static let setupURL = URL(string: "https://github.com/defcore/WinterWonder#claude-usage")!
    private static let blizzardThreshold = 90.0

    /// Used share of each window in percent (0...100), nil when unknown.
    @Published private(set) var fiveHour: Double?
    @Published private(set) var sevenDay: Double?

    private var timer: Timer?
    private var wasAboveThreshold = false

    private var fileURL: URL {
        if let path = UserDefaults.standard.string(forKey: "WWUsageFile") { return URL(fileURLWithPath: path) }
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".claude/winterwunder-usage.json")
    }

    var hasData: Bool { fiveHour != nil || sevenDay != nil }

    func start() {
        reload()
        timer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { _ in
            MainActor.assumeIsolated { ClaudeUsage.shared.reload() }
        }
    }

    /// Used percentage of the window chosen in the settings, nil when unknown.
    var used: Double? {
        switch AppSettings.shared.usageWindow {
        case .fiveHour: return fiveHour
        case .sevenDay: return sevenDay
        case .max:
            guard let a = fiveHour ?? sevenDay else { return nil }
            return Swift.max(a, sevenDay ?? a)
        }
    }

    /// Snowfall intensity (0...1) from the usage, or nil when the feature is off or there is no data.
    var intensity: Double? {
        let s = AppSettings.shared
        guard s.usageSnow, let used else { return nil }
        let t = Swift.min(1, Swift.max(0, (s.usageMode == .used ? used : 100 - used) / 100))
        return s.usageMin + (s.usageMax - s.usageMin) * t
    }

    var statusText: String {
        guard hasData else { return L("usage.noData") }
        func part(_ key: String, _ value: Double?) -> String {
            "\(L(key)): " + (value.map { "\(Int($0.rounded())) %" } ?? "–")
        }
        return part("usage.five", fiveHour) + " · " + part("usage.week", sevenDay) + " " + L("usage.used")
    }

    private func reload() {
        var five: Double?
        var week: Double?
        if let data = try? Data(contentsOf: fileURL),
           let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            let limits = json["rate_limits"] as? [String: Any] ?? json
            five = Self.usedNow(limits["five_hour"])
            week = Self.usedNow(limits["seven_day"])
        }
        if five != fiveHour { fiveHour = five }
        if week != sevenDay { sevenDay = week }

        // One blizzard each time the chosen window climbs past the threshold.
        let s = AppSettings.shared
        let above = (used ?? 0) >= Self.blizzardThreshold
        if above, !wasAboveThreshold, s.usageSnow, s.usageBlizzard { SnowWorld.shared.startBlizzard() }
        wasAboveThreshold = above
    }

    /// Used percentage of one window; a window whose reset time has passed counts as empty again.
    private static func usedNow(_ window: Any?) -> Double? {
        guard let w = window as? [String: Any], let used = (w["used_percentage"] as? NSNumber)?.doubleValue else { return nil }
        if let reset = (w["resets_at"] as? NSNumber)?.doubleValue, reset < Date().timeIntervalSince1970 { return 0 }
        return Swift.min(100, Swift.max(0, used))
    }
}
