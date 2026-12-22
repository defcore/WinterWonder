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

    /// Short label for the quick panel and the settings window.
    static var pillText: String {
        switch daysUntilChristmasEve {
        case let d where d >= 2: return L("quick.days", d)
        case 1: return L("quick.tomorrow")
        case 0: return L("countdown.short.today")
        default: return L("quick.after")
        }
    }
}
