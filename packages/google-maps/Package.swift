// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "WawjsCapacitorGoogleMaps",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "WawjsCapacitorGoogleMaps",
            targets: ["GoogleMapsPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor.git", from: "9.0.0"),
        .package(url: "https://github.com/googlemaps/ios-maps-sdk.git", from: "10.15.0"),
        .package(url: "https://github.com/swhitty/SwiftDraw.git", from: "0.31.0")
    ],
    targets: [
        .target(
            name: "GoogleMapsPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor"),
                .product(name: "GoogleMaps", package: "ios-maps-sdk"),
                .product(name: "SwiftDraw", package: "SwiftDraw")
            ],
            path: "ios/Sources/GoogleMapsPlugin"),
        .testTarget(
            name: "GoogleMapsPluginTests",
            dependencies: ["GoogleMapsPlugin"],
            path: "ios/Tests/GoogleMapsPluginTests")
    ]
)
