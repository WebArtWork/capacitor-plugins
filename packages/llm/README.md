# @wawjs/capacitor-llm

Language models for Capacitor apps on Android, iOS, the web and Electron, with one chat API on every platform.

## What it is for

Chat, summaries, rewriting and other text generation, on the device when it has a model and on a server when it
does not:

- **Android**: Gemini Nano through Google's [ML Kit GenAI Prompt API](https://developers.google.com/ml-kit/genai/prompt/android)
  (AICore). Only phones with Gemini Nano have it (Pixel 9 and newer, Galaxy S25 and other recent flagships).
- **iOS**: Apple's [Foundation Models](https://developer.apple.com/documentation/foundationmodels) on iOS 26 with
  Apple Intelligence (iPhone 15 Pro and newer).
- **Web**: Chrome's built-in model ([Prompt API](https://developer.chrome.com/docs/ai/prompt-api)) where the browser
  has it. Most browsers do not, so on the web a server is the usual backend.
- **Electron**: [Ollama](https://ollama.com) on the user's computer. The plugin finds it, starts it, downloads
  models and, after the user agrees, installs it.
- **Server, everywhere**: any OpenAI-compatible `chat/completions` server: your own back end, Ollama, LM Studio,
  llama.cpp server, vLLM.

The flow follows Capawesome's LLM plugin: check availability, download the model if needed, create a chat, send
messages (whole or streamed), cancel. Chats on a server run in the plugin's TypeScript the same way on every
platform.

## Compatibility

| Plugin | Capacitor | Android                                                    | iOS                                                     | Electron                                                  |
| ------ | --------- | ---------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------- |
| 9.x    | 9.x       | 8.0 (API 26) or later; Gemini Nano needs a supported phone | 16 or later; the device model needs iOS 26 and Xcode 26 | `@capawesome/capacitor-electron` with Node.js 24 or later |

## Installation

```bash
npm install @wawjs/capacitor-llm
npx cap sync
```

## Usage

```ts
import { Llm } from '@wawjs/capacitor-llm';

await Llm.configure({
  // Optional: used when the device has no model, and first on the web.
  server: {
    url: 'https://api.example.com/v1',
    model: 'gpt-4.1-mini',
    headers: async () => ({ Authorization: `Bearer ${await auth.token()}` }),
  },
});

const { status, backend } = await Llm.getAvailability();
if (status === 'downloadable' && backend !== 'server') {
  await Llm.addListener('downloadProgress', ({ progress }) =>
    console.log(progress),
  );
  await Llm.downloadModel();
}

const chat = await Llm.createChat({
  instructions: 'Answer in Ukrainian, in two sentences.',
});

await Llm.addListener('textChunk', ({ chatId, text }) => {
  if (chatId === chat.id) output.textContent += text;
});
const { text } = await Llm.streamText({
  chatId: chat.id,
  prompt: 'What is Capacitor?',
});

await Llm.deleteChat({ id: chat.id });
```

`backend` on `createChat()` or `configure()` picks where chats run: `'device'`, `'server'` or `'auto'` (the
default). With `'auto'`, Android, iOS and Electron use the device model when it is ready and the server otherwise;
the web uses the server when one is set and Chrome's model otherwise.

### Keys stay on the server

Never put a provider's secret key in an app: anyone can read it there. Point `server.url` at your own back end,
which holds the key and checks the user, and pass the signed-in user's token in `headers`. A local Ollama or a
server inside your network needs no key.

### Electron: Ollama

```ts
await Llm.configure({ ollama: { model: 'gemma3:4b' } });

const runtime = await Llm.getRuntime();
if (
  !runtime.installed &&
  (await askUser('Install Ollama (about 1 GB) to run AI on this computer?'))
) {
  await Llm.installRuntime(); // winget on Windows, Homebrew on macOS; Linux opens ollama.com/download
}
if (!runtime.modelDownloaded) await Llm.downloadModel(); // gemma3:4b is about 3.3 GB
```

- The plugin talks to Ollama from Electron's main process, so the renderer's Content Security Policy and Ollama's
  allowed origins need no change.
- Ollama that is installed but stopped is started on the next `getAvailability()` or message.
- `installRuntime()` installs a program on the user's computer: call it only after the user agreed in your UI.
- For the `server` backend in Electron, add the server's origin to `connect-src` in the app's Content Security
  Policy.

### Android

Gemini Nano runs only on supported phones with AICore, and only while the app is in the foreground. The model has
a small context (about 4,000 tokens), so a chat sends at most its latest 20 turns. Emulators cannot run it.

### iOS

The device model needs iOS 26 and an app built with Xcode 26. Older builds and devices report `unavailable`,
`device-not-eligible` or `not-enabled` (Apple Intelligence off), and chats use the server. iOS downloads the model
itself; `downloadModel()` cannot start it.

### Web

Chrome may require a click on the page before `downloadModel()` can start the download. Other browsers report
`unavailable`.

## API

<docgen-index>

* [`configure(...)`](#configure)
* [`getAvailability()`](#getavailability)
* [`downloadModel(...)`](#downloadmodel)
* [`createChat(...)`](#createchat)
* [`deleteChat(...)`](#deletechat)
* [`generateText(...)`](#generatetext)
* [`streamText(...)`](#streamtext)
* [`cancelGeneration(...)`](#cancelgeneration)
* [`getRuntime()`](#getruntime)
* [`installRuntime()`](#installruntime)
* [`removeModel(...)`](#removemodel)
* [`addListener('textChunk', ...)`](#addlistenertextchunk-)
* [`addListener('downloadProgress', ...)`](#addlistenerdownloadprogress-)
* [`addListener('availabilityChange', ...)`](#addlisteneravailabilitychange-)
* [`removeAllListeners()`](#removealllisteners)
* [Interfaces](#interfaces)
* [Type Aliases](#type-aliases)

</docgen-index>

<docgen-api>
<!--Update the source file JSDoc comments and rerun docgen to update the docs below-->

Language models on every platform: the device's own model, a server, or Ollama on the desktop.

### configure(...)

```typescript
configure(options: LlmConfig) => Promise<void>
```

Sets the server, the default backend and, on Electron, Ollama. Call it before creating chats.

| Param         | Type                                            |
| ------------- | ----------------------------------------------- |
| **`options`** | <code><a href="#llmconfig">LlmConfig</a></code> |

--------------------


### getAvailability()

```typescript
getAvailability() => Promise<GetAvailabilityResult>
```

Never rejects.

**Returns:** <code>Promise&lt;<a href="#getavailabilityresult">GetAvailabilityResult</a>&gt;</code>

--------------------


### downloadModel(...)

```typescript
downloadModel(options?: DownloadModelOptions | undefined) => Promise<void>
```

Downloads the device model when the status is `downloadable`. Android: Gemini Nano. Web: the browser's model
(Chrome may require a click on the page first). Electron: the Ollama model. Progress comes as `downloadProgress`.

| Param         | Type                                                                  |
| ------------- | --------------------------------------------------------------------- |
| **`options`** | <code><a href="#downloadmodeloptions">DownloadModelOptions</a></code> |

--------------------


### createChat(...)

```typescript
createChat(options?: CreateChatOptions | undefined) => Promise<CreateChatResult>
```

| Param         | Type                                                            |
| ------------- | --------------------------------------------------------------- |
| **`options`** | <code><a href="#createchatoptions">CreateChatOptions</a></code> |

**Returns:** <code>Promise&lt;<a href="#createchatresult">CreateChatResult</a>&gt;</code>

--------------------


### deleteChat(...)

```typescript
deleteChat(options: DeleteChatOptions) => Promise<void>
```

Cancels a generation in progress and forgets the chat.

| Param         | Type                                                            |
| ------------- | --------------------------------------------------------------- |
| **`options`** | <code><a href="#deletechatoptions">DeleteChatOptions</a></code> |

--------------------


### generateText(...)

```typescript
generateText(options: GenerateTextOptions) => Promise<GenerateTextResult>
```

Sends a message and resolves with the whole answer. The chat remembers both.

| Param         | Type                                                                |
| ------------- | ------------------------------------------------------------------- |
| **`options`** | <code><a href="#generatetextoptions">GenerateTextOptions</a></code> |

**Returns:** <code>Promise&lt;<a href="#generatetextresult">GenerateTextResult</a>&gt;</code>

--------------------


### streamText(...)

```typescript
streamText(options: StreamTextOptions) => Promise<StreamTextResult>
```

Like `generateText()`, and the answer also arrives piece by piece as `textChunk` events.

| Param         | Type                                                                |
| ------------- | ------------------------------------------------------------------- |
| **`options`** | <code><a href="#generatetextoptions">GenerateTextOptions</a></code> |

**Returns:** <code>Promise&lt;<a href="#generatetextresult">GenerateTextResult</a>&gt;</code>

--------------------


### cancelGeneration(...)

```typescript
cancelGeneration(options: CancelGenerationOptions) => Promise<void>
```

Stops the answer in progress: its call rejects with `GENERATION_CANCELED`.

| Param         | Type                                                                        |
| ------------- | --------------------------------------------------------------------------- |
| **`options`** | <code><a href="#cancelgenerationoptions">CancelGenerationOptions</a></code> |

--------------------


### getRuntime()

```typescript
getRuntime() => Promise<RuntimeStatus>
```

Electron only: Ollama's state and models.

**Returns:** <code>Promise&lt;<a href="#runtimestatus">RuntimeStatus</a>&gt;</code>

--------------------


### installRuntime()

```typescript
installRuntime() => Promise<RuntimeStatus>
```

Electron only: installs Ollama (winget on Windows, Homebrew on macOS) and starts it. Call it only after the user
agreed in your UI: it installs a program on their computer. Where it cannot install, it opens Ollama's download
page and rejects with `INSTALL_FAILED`.

**Returns:** <code>Promise&lt;<a href="#runtimestatus">RuntimeStatus</a>&gt;</code>

--------------------


### removeModel(...)

```typescript
removeModel(options: RemoveModelOptions) => Promise<void>
```

Electron only: deletes a downloaded Ollama model.

| Param         | Type                                                              |
| ------------- | ----------------------------------------------------------------- |
| **`options`** | <code><a href="#removemodeloptions">RemoveModelOptions</a></code> |

--------------------


### addListener('textChunk', ...)

```typescript
addListener(eventName: 'textChunk', listener: (event: TextChunkEvent) => void) => Promise<PluginListenerHandle>
```

| Param           | Type                                                                          |
| --------------- | ----------------------------------------------------------------------------- |
| **`eventName`** | <code>'textChunk'</code>                                                      |
| **`listener`**  | <code>(event: <a href="#textchunkevent">TextChunkEvent</a>) =&gt; void</code> |

**Returns:** <code>Promise&lt;<a href="#pluginlistenerhandle">PluginListenerHandle</a>&gt;</code>

--------------------


### addListener('downloadProgress', ...)

```typescript
addListener(eventName: 'downloadProgress', listener: (event: DownloadProgressEvent) => void) => Promise<PluginListenerHandle>
```

| Param           | Type                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------- |
| **`eventName`** | <code>'downloadProgress'</code>                                                             |
| **`listener`**  | <code>(event: <a href="#downloadprogressevent">DownloadProgressEvent</a>) =&gt; void</code> |

**Returns:** <code>Promise&lt;<a href="#pluginlistenerhandle">PluginListenerHandle</a>&gt;</code>

--------------------


### addListener('availabilityChange', ...)

```typescript
addListener(eventName: 'availabilityChange', listener: (event: AvailabilityChangeEvent) => void) => Promise<PluginListenerHandle>
```

| Param           | Type                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------- |
| **`eventName`** | <code>'availabilityChange'</code>                                                               |
| **`listener`**  | <code>(event: <a href="#availabilitychangeevent">AvailabilityChangeEvent</a>) =&gt; void</code> |

**Returns:** <code>Promise&lt;<a href="#pluginlistenerhandle">PluginListenerHandle</a>&gt;</code>

--------------------


### removeAllListeners()

```typescript
removeAllListeners() => Promise<void>
```

--------------------


### Interfaces


#### LlmConfig

| Prop          | Type                                                          | Description                                                                 |
| ------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **`backend`** | <code><a href="#backend">Backend</a></code>                   | The backend of new chats when `createChat()` names none. Default: `'auto'`. |
| **`server`**  | <code><a href="#serverconfig">ServerConfig</a> \| null</code> | The server for the `server` backend. `null` removes it.                     |
| **`ollama`**  | <code><a href="#ollamaconfig">OllamaConfig</a></code>         | Electron only.                                                              |


#### ServerConfig

An OpenAI-compatible chat completions server: Ollama, LM Studio, llama.cpp server, vLLM, OpenAI, or the app's own
back end. The plugin calls `POST {url}/chat/completions`.

Never put a provider's secret key in an app: anyone can read it there. Point `url` at your own back end (which
holds the key) and pass the signed-in user's token in `headers`, or at a server that needs no key.

| Prop          | Type                                                                                                                                                                                                  | Description                                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`url`**     | <code>string</code>                                                                                                                                                                                   | The API base, for example `'https://api.example.com/v1'` or `'http://127.0.0.1:11434/v1'`.                                                                      |
| **`model`**   | <code>string</code>                                                                                                                                                                                   | The model name the server expects. Some servers have a default and accept none.                                                                                 |
| **`headers`** | <code><a href="#record">Record</a>&lt;string, string&gt; \| (() =&gt; <a href="#record">Record</a>&lt;string, string&gt; \| Promise&lt;<a href="#record">Record</a>&lt;string, string&gt;&gt;)</code> | Headers for every request, for example `{ Authorization: 'Bearer &lt;user token&gt;' }`. A function is called before each request, so a token can be refreshed. |


#### OllamaConfig

Electron: where Ollama runs and which model chats use.

| Prop        | Type                | Description                                                                              |
| ----------- | ------------------- | ---------------------------------------------------------------------------------------- |
| **`host`**  | <code>string</code> | Default: `'http://127.0.0.1:11434'`.                                                     |
| **`model`** | <code>string</code> | The Ollama model for chats and `downloadModel()`. Default: `'gemma3:4b'` (about 3.3 GB). |


#### GetAvailabilityResult

| Prop          | Type                                                              | Description                                                                           |
| ------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **`status`**  | <code><a href="#availabilitystatus">AvailabilityStatus</a></code> | The state of the device model.                                                        |
| **`server`**  | <code>boolean</code>                                              | Whether a server is set.                                                              |
| **`backend`** | <code>'device' \| 'server' \| null</code>                         | Where a chat with `backend: 'auto'` would run now, or `null` when nothing can run it. |


#### DownloadModelOptions

| Prop        | Type                | Description                                                            |
| ----------- | ------------------- | ---------------------------------------------------------------------- |
| **`model`** | <code>string</code> | Electron: the Ollama model to download. Default: the configured model. |


#### CreateChatResult

| Prop          | Type                              | Description          |
| ------------- | --------------------------------- | -------------------- |
| **`id`**      | <code>string</code>               |                      |
| **`backend`** | <code>'device' \| 'server'</code> | Where the chat runs. |


#### CreateChatOptions

| Prop                  | Type                                        | Description                                                                                     |
| --------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **`id`**              | <code>string</code>                         | Default: a random id. Creating a chat with an id in use fails with `CHAT_ALREADY_EXISTS`.       |
| **`instructions`**    | <code>string</code>                         | System instructions for the whole chat, for example `'Answer in Ukrainian, in two sentences.'`. |
| **`maxOutputTokens`** | <code>number</code>                         | Default for every message of the chat.                                                          |
| **`temperature`**     | <code>number</code>                         | Default for every message of the chat. From `0` (most predictable) up.                          |
| **`backend`**         | <code><a href="#backend">Backend</a></code> | Default: the `backend` of `configure()`, else `'auto'`.                                         |
| **`model`**           | <code>string</code>                         | The model on the server, or in Ollama on Electron. Default: the configured model.               |


#### DeleteChatOptions

| Prop     | Type                |
| -------- | ------------------- |
| **`id`** | <code>string</code> |


#### GenerateTextResult

| Prop       | Type                |
| ---------- | ------------------- |
| **`text`** | <code>string</code> |


#### GenerateTextOptions

| Prop                  | Type                | Description            |
| --------------------- | ------------------- | ---------------------- |
| **`chatId`**          | <code>string</code> |                        |
| **`prompt`**          | <code>string</code> |                        |
| **`maxOutputTokens`** | <code>number</code> | For this message only. |
| **`temperature`**     | <code>number</code> | For this message only. |


#### CancelGenerationOptions

| Prop         | Type                |
| ------------ | ------------------- |
| **`chatId`** | <code>string</code> |


#### RuntimeStatus

Electron: Ollama on this computer.

| Prop                  | Type                      | Description                                         |
| --------------------- | ------------------------- | --------------------------------------------------- |
| **`name`**            | <code>'ollama'</code>     |                                                     |
| **`installed`**       | <code>boolean</code>      |                                                     |
| **`running`**         | <code>boolean</code>      |                                                     |
| **`version`**         | <code>string</code>       |                                                     |
| **`host`**            | <code>string</code>       |                                                     |
| **`model`**           | <code>string</code>       | The configured model, and whether it is downloaded. |
| **`modelDownloaded`** | <code>boolean</code>      |                                                     |
| **`models`**          | <code>LocalModel[]</code> | Every downloaded model.                             |


#### LocalModel

| Prop            | Type                |
| --------------- | ------------------- |
| **`name`**      | <code>string</code> |
| **`sizeBytes`** | <code>number</code> |


#### RemoveModelOptions

| Prop        | Type                |
| ----------- | ------------------- |
| **`model`** | <code>string</code> |


#### PluginListenerHandle

| Prop         | Type                                      |
| ------------ | ----------------------------------------- |
| **`remove`** | <code>() =&gt; Promise&lt;void&gt;</code> |


#### TextChunkEvent

| Prop         | Type                | Description                                  |
| ------------ | ------------------- | -------------------------------------------- |
| **`chatId`** | <code>string</code> |                                              |
| **`text`**   | <code>string</code> | The new text, to append to what came before. |


#### DownloadProgressEvent

| Prop           | Type                | Description                                  |
| -------------- | ------------------- | -------------------------------------------- |
| **`progress`** | <code>number</code> | From `0` to `1`, when the size is known.     |
| **`model`**    | <code>string</code> | Electron: the Ollama model being downloaded. |


#### AvailabilityChangeEvent

| Prop         | Type                                                              |
| ------------ | ----------------------------------------------------------------- |
| **`status`** | <code><a href="#availabilitystatus">AvailabilityStatus</a></code> |


### Type Aliases


#### Backend

Where a chat runs.

- `device`: the model on this device. Android: Gemini Nano (ML Kit GenAI Prompt API). iOS: Apple's Foundation
  Models. Web: the browser's built-in model (Chrome's Prompt API). Electron: Ollama on this computer.
- `server`: the OpenAI-compatible server set with `configure({ server })`.
- `auto`: on Android, iOS and Electron the device model when it is ready, else the server; on the web the server
  when one is set, else the browser's model.

<code>'auto' | 'device' | 'server'</code>


#### Record

Construct a type with a set of properties K of type T

<code>{ [P in K]: T; }</code>


#### AvailabilityStatus

The state of the device model.

- `available`: ready to use.
- `downloadable`: supported, but the model is not on the device yet: call `downloadModel()`.
- `downloading`: the model is being downloaded.
- `not-installed`: Electron only: Ollama is not installed; `installRuntime()` installs it.
- `not-ready`: supported, but not ready for another reason (Ollama not running, the system still preparing the
  model). Try again later.
- `not-enabled`: iOS: Apple Intelligence is turned off in Settings.
- `device-not-eligible`: iOS: the device cannot run Apple Intelligence.
- `unavailable`: not supported here (an Android phone without Gemini Nano, a browser without a built-in model).

<code>'available' | 'downloadable' | 'downloading' | 'not-installed' | 'not-ready' | 'not-enabled' | 'device-not-eligible' | 'unavailable'</code>


#### StreamTextOptions

<code><a href="#generatetextoptions">GenerateTextOptions</a></code>


#### StreamTextResult

<code><a href="#generatetextresult">GenerateTextResult</a></code>

</docgen-api>
