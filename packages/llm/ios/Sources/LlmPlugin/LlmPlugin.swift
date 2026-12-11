import Capacitor
import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// The device model on iOS: Apple's Foundation Models (iOS 26 with Apple Intelligence). Elsewhere the status says
/// why it is missing, and apps use a server.
@objc(LlmPlugin)
public class LlmPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LlmPlugin"
    public let jsName = "WawjsLlm"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getAvailability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downloadModel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "createChat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteChat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelGeneration", returnType: CAPPluginReturnPromise)
    ]

    private let lock = NSLock()
    private var settings: [String: ChatSettings] = [:]
    private var sessions: [String: AnyObject] = [:]
    private var tasks: [String: Task<Void, Never>] = [:]

    @objc func getAvailability(_ call: CAPPluginCall) {
        call.resolve(["status": status()])
    }

    @objc func downloadModel(_ call: CAPPluginCall) {
        // The system downloads Apple's model itself; apps cannot start it.
        if status() == "available" {
            call.resolve()
        } else {
            call.reject("iOS downloads the model itself, once Apple Intelligence is on.", "UNAVAILABLE")
        }
    }

    @objc func createChat(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty else {
            return call.reject("The chat needs an id.", "INVALID_ARGUMENT")
        }
        let chat = ChatSettings(
            instructions: call.getString("instructions"),
            maxOutputTokens: call.getInt("maxOutputTokens"),
            temperature: call.getDouble("temperature")
        )
        lock.lock()
        defer { lock.unlock() }
        if settings[id] != nil {
            return call.reject("A chat with id \"\(id)\" already exists.", "CHAT_ALREADY_EXISTS")
        }
        settings[id] = chat
        call.resolve()
    }

    @objc func deleteChat(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            return call.reject("The chat needs an id.", "INVALID_ARGUMENT")
        }
        lock.lock()
        tasks.removeValue(forKey: id)?.cancel()
        settings.removeValue(forKey: id)
        sessions.removeValue(forKey: id)
        lock.unlock()
        call.resolve()
    }

    @objc func cancelGeneration(_ call: CAPPluginCall) {
        guard let id = call.getString("chatId") else {
            return call.reject("The chat needs an id.", "INVALID_ARGUMENT")
        }
        lock.lock()
        tasks[id]?.cancel()
        lock.unlock()
        call.resolve()
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard let chatId = call.getString("chatId"), let prompt = call.getString("prompt") else {
            return call.reject("The chat id and prompt are required.", "INVALID_ARGUMENT")
        }
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            return generateWithModel(call, chatId: chatId, prompt: prompt)
        }
        #endif
        call.reject("Foundation Models need iOS 26.", "UNAVAILABLE")
    }

    private func status() -> String {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available:
                return "available"
            case .unavailable(.deviceNotEligible):
                return Availability.status(eligible: false, enabled: false, ready: false)
            case .unavailable(.appleIntelligenceNotEnabled):
                return Availability.status(eligible: true, enabled: false, ready: false)
            case .unavailable:
                return Availability.status(eligible: true, enabled: true, ready: false)
            }
        }
        #endif
        return "unavailable"
    }

    #if canImport(FoundationModels)
    @available(iOS 26.0, *)
    private func generateWithModel(_ call: CAPPluginCall, chatId: String, prompt: String) {
        lock.lock()
        defer { lock.unlock() }
        guard let chat = settings[chatId] else {
            return call.reject("There is no chat with id \"\(chatId)\".", "CHAT_NOT_FOUND")
        }
        if tasks[chatId] != nil {
            return call.reject("The chat is still answering.", "GENERATION_IN_PROGRESS")
        }
        // The session keeps the conversation; it is made on the first message.
        let session = (sessions[chatId] as? LanguageModelSession) ?? {
            let made = chat.instructions.map { LanguageModelSession(instructions: $0) } ?? LanguageModelSession()
            sessions[chatId] = made
            return made
        }()
        let options = GenerationOptions(
            temperature: call.getDouble("temperature") ?? chat.temperature,
            maximumResponseTokens: call.getInt("maxOutputTokens") ?? chat.maxOutputTokens
        )
        let stream = call.getBool("stream") ?? false
        tasks[chatId] = Task { [weak self] in
            defer {
                self?.lock.lock()
                self?.tasks.removeValue(forKey: chatId)
                self?.lock.unlock()
            }
            do {
                var text = ""
                if stream {
                    for try await snapshot in session.streamResponse(to: prompt, options: options) {
                        // Each snapshot holds the whole answer so far.
                        let whole = snapshot.content
                        if whole.count > text.count, whole.hasPrefix(text) {
                            let piece = String(whole.dropFirst(text.count))
                            self?.notifyListeners("textChunk", data: ["chatId": chatId, "text": piece])
                        }
                        text = whole
                    }
                } else {
                    text = try await session.respond(to: prompt, options: options).content
                }
                try Task.checkCancellation()
                call.resolve(["text": text])
            } catch is CancellationError {
                call.reject("The generation was canceled.", "GENERATION_CANCELED")
            } catch let error as LanguageModelSession.GenerationError {
                if case .exceededContextWindowSize = error {
                    // The session cannot continue; the next message starts a fresh one with the same instructions.
                    self?.lock.lock()
                    self?.sessions.removeValue(forKey: chatId)
                    self?.lock.unlock()
                }
                call.reject(error.localizedDescription, "GENERATION_FAILED")
            } catch {
                call.reject(error.localizedDescription, "GENERATION_FAILED")
            }
        }
    }
    #endif
}
