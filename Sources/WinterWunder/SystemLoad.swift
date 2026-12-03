import AppKit

/// Which system measure drives the snowfall.
enum LoadSource: String, CaseIterable, Identifiable {
    case cpu, memory, max

    var id: String { rawValue }
    var label: String { L("load.source.\(rawValue)") }
}

/// Snowfall intensity from the optional drivers (Claude usage, system load). With several on, the
/// strongest wins; nil means none applies and the normal intensity setting is used.
@MainActor
enum SnowDrive {
    static var intensity: Double? {
        [ClaudeUsage.shared.intensity, SystemLoad.shared.intensity].compactMap { $0 }.max()
    }
}

/// Processor and memory load of this Mac, sampled every 2 seconds and smoothed so the snowfall
/// changes gently. Debug: `-WWLoadTest <percent>` reports a fixed load for both measures.
@MainActor
final class SystemLoad: ObservableObject {
    static let shared = SystemLoad()

    private static let interval: TimeInterval = 2
    private static let smoothing = 0.3
    private static let blizzardThreshold = 90.0
    /// The blizzard can start again only after the load fell below this, so it does not repeat while hovering at 90 %.
    private static let rearmBelow = 75.0

    /// Load in percent (0...100): all cores together, and used share of the physical memory.
    @Published private(set) var cpu = 0.0
    @Published private(set) var memory = 0.0

    private var timer: Timer?
    private var lastTicks: (busy: Double, total: Double)?
    private var armed = true

    func start() {
        lastTicks = Self.cpuTicks()
        memory = Self.memoryUsed() ?? 0
        timer = Timer.scheduledTimer(withTimeInterval: Self.interval, repeats: true) { _ in
            MainActor.assumeIsolated { SystemLoad.shared.sample() }
        }
    }

    /// Load of the measure chosen in the settings, in percent.
    var value: Double {
        switch AppSettings.shared.loadSource {
        case .cpu: return cpu
        case .memory: return memory
        case .max: return Swift.max(cpu, memory)
        }
    }

    /// Snowfall intensity (0...1) from the load, or nil when the feature is off.
    var intensity: Double? {
        let s = AppSettings.shared
        guard s.loadSnow else { return nil }
        return s.loadMin + (s.loadMax - s.loadMin) * Swift.min(1, Swift.max(0, value / 100))
    }

    var statusText: String { "CPU: \(Int(cpu.rounded())) % · RAM: \(Int(memory.rounded())) %" }

    private func sample() {
        var rawCPU = cpu
        if let now = Self.cpuTicks() {
            if let last = lastTicks, now.total > last.total {
                rawCPU = (now.busy - last.busy) / (now.total - last.total) * 100
            }
            lastTicks = now
        }
        var rawMemory = Self.memoryUsed() ?? memory
        if UserDefaults.standard.object(forKey: "WWLoadTest") != nil {
            rawCPU = UserDefaults.standard.double(forKey: "WWLoadTest")
            rawMemory = rawCPU
        }
        cpu += (rawCPU - cpu) * Self.smoothing
        memory += (rawMemory - memory) * Self.smoothing

        let s = AppSettings.shared
        if value >= Self.blizzardThreshold {
            if armed, s.loadSnow, s.loadBlizzard { SnowWorld.shared.startBlizzard() }
            armed = false
        } else if value < Self.rearmBelow {
            armed = true
        }
    }

    /// Busy and total processor ticks since boot, summed over all cores.
    private static func cpuTicks() -> (busy: Double, total: Double)? {
        var info = host_cpu_load_info()
        var count = mach_msg_type_number_t(MemoryLayout<host_cpu_load_info>.size / MemoryLayout<integer_t>.size)
        let result = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                host_statistics(mach_host_self(), HOST_CPU_LOAD_INFO, $0, &count)
            }
        }
        guard result == KERN_SUCCESS else { return nil }
        let (user, system, idle, nice) = info.cpu_ticks
        let busy = Double(user) + Double(system) + Double(nice)
        return (busy, busy + Double(idle))
    }

    /// Used share of the physical memory in percent (active, wired and compressed pages).
    private static func memoryUsed() -> Double? {
        var info = vm_statistics64()
        var count = mach_msg_type_number_t(MemoryLayout<vm_statistics64>.size / MemoryLayout<integer_t>.size)
        let result = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
                host_statistics64(mach_host_self(), HOST_VM_INFO64, $0, &count)
            }
        }
        guard result == KERN_SUCCESS else { return nil }
        let pages = Double(info.active_count) + Double(info.wire_count) + Double(info.compressor_page_count)
        let total = Double(ProcessInfo.processInfo.physicalMemory)
        return total > 0 ? Swift.min(100, pages * Double(vm_kernel_page_size) / total * 100) : nil
    }
}
