# AI usage guide for @wawjs/capacitor-llm

Context for Codex, Claude Code, Cursor and other coding agents in a Capacitor 9 app that depends on
`@wawjs/capacitor-llm`.

## Agent instructions

Copy these notes into the project's `AGENTS.md` or `CLAUDE.md`:

```md
- This Capacitor 9 app uses `@wawjs/capacitor-llm` for chat with language models on Android, iOS, the web and
  Electron. Import `Llm` from `@wawjs/capacitor-llm`.
- Call it only through one feature service (for example `AiChatService`), never from pages or components
  directly. The service configures the plugin once and owns chats.
- Flow: `Llm.configure(...)`, `Llm.getAvailability()`, `Llm.downloadModel()` when status is `downloadable`,
  `Llm.createChat({ instructions })`, then `generateText` (whole) or `streamText` (with the `textChunk` listener),
  `cancelGeneration`, and `deleteChat` when done.
- The backend is `'device'`, `'server'` or `'auto'` (default). Always plan for the server fallback: most
  devices and browsers have no on-device model.
- Never put a provider's secret key in the app. Point `server.url` at our own back end (OpenAI-compatible
  `chat/completions`) and send the signed-in user's token in `server.headers`.
- Electron uses Ollama. Call `installRuntime()` only after the user agreed in our UI.
- Remove listeners (`addListener` returns a handle) when the service is destroyed.
- The package major is the Capacitor major (`9.x.y`).
```

## What it wraps

- Android: Gemini Nano through the ML Kit GenAI Prompt API (AICore), supported phones only. iOS: Apple
  Foundation Models (iOS 26, Apple Intelligence, built with Xcode 26). Web: Chrome's built-in Prompt API.
  Electron: Ollama on the user's computer. Everywhere: any OpenAI-compatible server.
- Server chats run in the plugin's TypeScript, the same on every platform.

## JS API

`configure`, `getAvailability`, `downloadModel`, `createChat`, `deleteChat`, `generateText`, `streamText`,
`cancelGeneration`, `getRuntime`, `installRuntime`, `removeModel`, listeners `textChunk`, `downloadProgress`,
`availabilityChange`, and `removeAllListeners`. Errors are rejections with a `code` (see `LlmErrorCode`).

## Traps

- Statuses `unavailable`, `device-not-eligible` and `not-enabled` mean the device model cannot be used; the chat
  then goes to the server (with `'auto'`). iOS downloads the model itself: `downloadModel()` cannot start it.
- Gemini Nano runs only while the app is in the foreground, has a small context (about 4,000 tokens, the last 20
  turns are sent) and does not run on emulators.
- Chrome may need a click on the page before `downloadModel()` can start.
- In Electron the app's Content Security Policy needs the server origin in `connect-src` for the `server`
  backend.
- Match `textChunk` events by `chatId`: several chats can stream at once.

## Boundaries

- Android and iOS builds are checked in CI on native runners; the web build is checked by `verify:web`.
- Prompts and keys are the app's concern; the plugin stores nothing on a server.
