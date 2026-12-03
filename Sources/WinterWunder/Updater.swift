import AppKit
import CryptoKit

/// Self-update from the release feed on the project page (`docs/latest.json`, written by scripts/publish.sh).
///
/// The feed names the newest version and, per file, the download URL and SHA-256. A newer app bundle is
/// downloaded, verified and unpacked next to the running one; `install()` swaps the bundles and relaunches.
/// Debug: `-WWUpdateFeed <url>` reads another feed (and skips the download host check),
/// `-WWUpdateInstall YES` installs a downloaded update without waiting for the click.
@MainActor
final class Updater: ObservableObject {
    static let shared = Updater()

    static let pageURL = URL(string: "https://defcore.github.io/WinterWonder/")!
    private static let feedURL = "https://defcore.github.io/WinterWonder/latest.json"
    private static let downloadPrefix = "https://github.com/defcore/WinterWonder/releases/download/"
    private static let checkInterval: TimeInterval = 6 * 3600

    enum State: Equatable {
        case idle, checking, upToDate, failed
        case downloading(String)
        /// Downloaded and verified, waiting for `install()`.
        case ready(String)
        /// A newer version exists, but this copy cannot replace itself (or automatic downloads are off).
        case available(String)
    }

    @Published private(set) var state: State = .idle

    /// Version of the running app bundle; nil when started outside a bundle (`swift run`).
    let currentVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String

    private struct Feed: Decodable {
        struct File: Decodable {
            let url: String
            let sha256: String
        }
        let version: String
        let files: [String: File]
    }

    private var stagedApp: URL?
    private var timer: Timer?
    private var announced: String?

    /// Regular checks while the app runs. They only download when the setting allows it.
    func start() {
        guard currentVersion != nil else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { Task { await self.check() } }
        timer = Timer.scheduledTimer(withTimeInterval: Self.checkInterval, repeats: true) { _ in
            Task { @MainActor in await Updater.shared.check() }
        }
    }

    /// Looks for a newer version. `manual` is a check the user asked for: it reports failures and
    /// downloads even when automatic downloads are switched off.
    func check(manual: Bool = false) async {
        guard let current = currentVersion else { return }
        switch state {
        case .checking, .downloading, .ready: return
        default: break
        }
        let previous = state
        if manual { state = .checking }
        do {
            let override = UserDefaults.standard.string(forKey: "WWUpdateFeed")
            guard let feedURL = URL(string: override ?? Self.feedURL) else { throw URLError(.badURL) }
            var request = URLRequest(url: feedURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
            request.setValue("WinterWunder/\(current)", forHTTPHeaderField: "User-Agent")
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode ?? 200 == 200 else { throw URLError(.badServerResponse) }
            let feed = try JSONDecoder().decode(Feed.self, from: data)

            guard Self.isNewer(feed.version, than: current) else {
                state = .upToDate
                return
            }
            guard let file = feed.files["macZip"], let url = URL(string: file.url),
                  override != nil || file.url.hasPrefix(Self.downloadPrefix) else { throw URLError(.badURL) }
            guard canReplaceBundle, manual || AppSettings.shared.autoUpdate else {
                state = .available(feed.version)
                return
            }
            state = .downloading(feed.version)
            stagedApp = try await download(url, sha256: file.sha256, version: feed.version)
            state = .ready(feed.version)
            announce(feed.version)
            if UserDefaults.standard.bool(forKey: "WWUpdateInstall") { install() }
        } catch {
            NSLog("WinterWunder: update check failed: \(error)")
            state = manual ? .failed : previous
        }
    }

    /// Replaces the running bundle with the downloaded one and relaunches. Opens the download page
    /// instead when this copy cannot replace itself.
    func install() {
        guard case .ready = state, let staged = stagedApp else {
            if case .available = state, canReplaceBundle {
                // Automatic downloads are off: fetch the update now, then install it.
                Task {
                    await check(manual: true)
                    if case .ready = state { install() }
                }
            } else {
                NSWorkspace.shared.open(Self.pageURL)
            }
            return
        }
        let bundle = Bundle.main.bundleURL
        do {
            _ = try FileManager.default.replaceItemAt(bundle, withItemAt: staged)
        } catch {
            NSLog("WinterWunder: update install failed: \(error)")
            state = .failed
            NSWorkspace.shared.open(Self.pageURL)
            return
        }
        // Relaunch once this process has exited.
        let relaunch = Process()
        relaunch.executableURL = URL(fileURLWithPath: "/bin/sh")
        relaunch.arguments = ["-c", "while kill -0 \"$1\" 2>/dev/null; do sleep 0.2; done; open \"$2\"", "sh",
                              String(ProcessInfo.processInfo.processIdentifier), bundle.path]
        try? relaunch.run()
        NSApp.terminate(nil)
    }

    // MARK: Internals

    /// True when the app sits in a folder this user may change (not on a disk image, not translocated).
    private var canReplaceBundle: Bool {
        let bundle = Bundle.main.bundleURL
        guard bundle.pathExtension == "app" else { return false }
        let path = bundle.path
        if path.contains("/AppTranslocation/") || path.hasPrefix("/Volumes/") { return false }
        return FileManager.default.isWritableFile(atPath: bundle.deletingLastPathComponent().path)
    }

    private func download(_ url: URL, sha256: String, version: String) async throws -> URL {
        let (data, response) = try await URLSession.shared.data(from: url)
        guard (response as? HTTPURLResponse)?.statusCode ?? 200 == 200 else { throw URLError(.badServerResponse) }
        let digest = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        guard digest == sha256.lowercased() else { throw CocoaError(.fileReadCorruptFile) }

        // A folder on the same volume as the app, so the swap in install() is a plain rename.
        let fm = FileManager.default
        let dir = try fm.url(for: .itemReplacementDirectory, in: .userDomainMask,
                             appropriateFor: Bundle.main.bundleURL, create: true)
        let zip = dir.appendingPathComponent("update.zip")
        try data.write(to: zip)
        let unzip = Process()
        unzip.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        unzip.arguments = ["-x", "-k", zip.path, dir.path]
        try unzip.run()
        await withCheckedContinuation { done in
            DispatchQueue.global().async {
                unzip.waitUntilExit()
                done.resume()
            }
        }
        try? fm.removeItem(at: zip)

        // The archive must contain this app in the announced version.
        let app = dir.appendingPathComponent(Bundle.main.bundleURL.lastPathComponent)
        guard unzip.terminationStatus == 0, let info = Bundle(url: app)?.infoDictionary,
              info["CFBundleIdentifier"] as? String == Bundle.main.bundleIdentifier,
              info["CFBundleShortVersionString"] as? String == version else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return app
    }

    private func announce(_ version: String) {
        guard announced != version else { return }
        announced = version
        let s = NSScreen.main?.frame ?? .zero
        DecorationStore.shared.say(L("update.ready.mac", text: version), at: CGPoint(x: s.midX, y: s.midY + 40), ttl: 9)
    }

    /// Compares dotted version numbers ("1.10.0" is newer than "1.9.2").
    static func isNewer(_ a: String, than b: String) -> Bool {
        let x = a.split(separator: ".").map { Int($0) ?? 0 }
        let y = b.split(separator: ".").map { Int($0) ?? 0 }
        for i in 0..<max(x.count, y.count) {
            let l = i < x.count ? x[i] : 0
            let r = i < y.count ? y[i] : 0
            if l != r { return l > r }
        }
        return false
    }
}
