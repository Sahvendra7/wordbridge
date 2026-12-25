// swift-tools-version: 6.0
import PackageDescription

// Pure logic shared by the app and its tests (`swift test` on the Mac). Mirrors web/src/*.ts.
let package = Package(
    name: "WordbridgeCore",
    platforms: [.iOS("27.0"), .macOS("15.0")],
    products: [.library(name: "WordbridgeCore", targets: ["WordbridgeCore"])],
    targets: [
        .target(name: "WordbridgeCore", resources: [.process("Resources")]),
        .testTarget(name: "WordbridgeCoreTests", dependencies: ["WordbridgeCore"]),
    ],
    swiftLanguageModes: [.v5]
)
