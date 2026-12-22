// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "PiNotifications",
    platforms: [.macOS(.v13)],
    targets: [
        .executableTarget(name: "PiNotifications"),
        .testTarget(name: "PiNotificationsTests", dependencies: ["PiNotifications"]),
    ]
)
