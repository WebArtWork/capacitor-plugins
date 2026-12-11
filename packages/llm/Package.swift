// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "WawjsCapacitorLlm",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "WawjsCapacitorLlm",
            targets: ["LlmPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor.git", from: "9.0.0")
    ],
    targets: [
        .target(
            name: "LlmPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor")
            ],
            path: "ios/Sources/LlmPlugin"),
        .testTarget(
            name: "LlmPluginTests",
            dependencies: ["LlmPlugin"],
            path: "ios/Tests/LlmPluginTests")
    ]
)
