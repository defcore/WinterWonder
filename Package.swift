// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "WinterWunder",
    platforms: [.macOS(.v14)],
    targets: [
        .executableTarget(
            name: "WinterWunder",
            path: "Sources/WinterWunder",
            linkerSettings: [
                .linkedFramework("AppKit"),
                .linkedFramework("SpriteKit"),
                .linkedFramework("Carbon"),
                .linkedFramework("ServiceManagement"),
                .linkedFramework("AVFoundation"),
                .linkedFramework("WebKit"),
                .linkedFramework("ApplicationServices"),
            ]
        )
    ]
)
