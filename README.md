# Capacitor Plugins

Capacitor plugins by [Web Art Work](https://webart.work), part of the App ITKP framework family
([app.itkamianets.com](https://app.itkamianets.com)). Every plugin supports Android, iOS and the web where
the platform allows it, and is published on npm as `@wawjs/capacitor-<name>`.

## Plugins

| Package | Description | Android | iOS | Web | Electron |
| --- | --- | --- | --- | --- | --- |
| [`@wawjs/capacitor-sqlite`](packages/sqlite) | SQLite with migrations, transactions and optional encryption | ✅ | ✅ | ✅ | ✅ |
| [`@wawjs/capacitor-google-maps`](packages/google-maps) | Native Google Maps under the WebView, native touch routing, SVG marker icons | ✅ | ✅ | ✅ | ✅ |
| [`@wawjs/capacitor-llm`](packages/llm) | Language models: the device model, a server, or Ollama on the desktop | ✅ | ✅ | ✅ | ✅ |

Electron support means the [Capawesome Electron platform](https://github.com/capawesome-team/capacitor-electron).

Every plugin has a page in the demo app, [capacitor-app.webart.work](https://capacitor-app.webart.work)
([source](https://github.com/WebArtWork/capacitor-app)), which installs the published versions.

## Installation

```bash
npm install @wawjs/capacitor-<name>
npx cap sync
```

Each plugin's README lists its setup steps and API.

## Versions

A plugin's major version is the Capacitor major it supports: `9.x` works with Capacitor 9, `10.x` with
Capacitor 10. All plugins move to a new major together when Capacitor does.

## Preview builds

Every pull request publishes preview builds through [pkg.pr.new](https://pkg.pr.new). The bot comment on
the pull request shows the install command, so a change can be tested in an app before it is released.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE). A package may carry its own license; its `LICENSE` file says so.
