// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "WawjsCapacitorSqlite",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "WawjsCapacitorSqlite",
            targets: ["SqlitePlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor.git", from: "9.0.0"),
        .package(url: "https://github.com/sqlcipher/SQLCipher.swift.git", from: "4.21.0")
    ],
    targets: [
        .target(
            name: "SqlitePlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor"),
                .product(name: "SQLCipher", package: "SQLCipher.swift")
            ],
            path: "ios/Sources/SqlitePlugin"),
        .testTarget(
            name: "SqlitePluginTests",
            dependencies: ["SqlitePlugin"],
            path: "ios/Tests/SqlitePluginTests")
    ]
)
