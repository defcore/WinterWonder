import Foundation

/// UI language support (German, English, Italian). Texts live in i18n/strings.json and are
/// generated into Strings.generated.swift by scripts/gen-i18n.js.
enum L10n {
    static let codes = ["de", "en", "it"]

    /// Index into the generated tables. Read from any context, written only on the main actor.
    nonisolated(unsafe) static var index = 1

    static var code: String { codes[index] }

    /// Resolves the "language" setting ("auto" or a language code) to a table index.
    static func apply(setting: String) {
        if let i = codes.firstIndex(of: setting) {
            index = i
            return
        }
        let preferred = Locale.preferredLanguages.first?.prefix(2).lowercased() ?? "en"
        index = codes.firstIndex(of: preferred) ?? 1
    }

    static var speechLocale: String { ["de-DE", "en-US", "it-IT"][index] }
}

/// Localized text for a key from i18n/strings.json. `%d` placeholders are filled with `args`.
func L(_ key: String, _ args: Int...) -> String {
    var s = wwStrings[key]?[L10n.index] ?? key
    for a in args {
        if let r = s.range(of: "%d") { s.replaceSubrange(r, with: String(a)) }
    }
    return s
}

/// Localized entries of a generated list (gift messages, Santa lines).
func L(list: [[String]]) -> [String] {
    list.map { $0[L10n.index] }
}

/// Localized text with a text value (e.g. a version number) in place of `%d`.
func L(_ key: String, text: String) -> String {
    (wwStrings[key]?[L10n.index] ?? key).replacingOccurrences(of: "%d", with: text)
}
