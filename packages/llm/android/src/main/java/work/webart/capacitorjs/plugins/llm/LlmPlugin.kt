package work.webart.capacitorjs.plugins.llm

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.GenAiException
import com.google.mlkit.genai.prompt.Content
import com.google.mlkit.genai.prompt.GenerateContentRequest
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.GenerativeModel
import com.google.mlkit.genai.prompt.SystemInstruction
import com.google.mlkit.genai.prompt.content
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * The device model on Android: Gemini Nano through ML Kit's GenAI Prompt API (AICore). Only phones with AICore and
 * Gemini Nano have it; elsewhere the status is `unavailable` and apps use a server.
 */
@CapacitorPlugin(name = "WawjsLlm")
class LlmPlugin : Plugin() {
    private class Chat(val conversation: Conversation) {
        @Volatile var job: Job? = null
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val chats = ConcurrentHashMap<String, Chat>()
    private var client: GenerativeModel? = null
    private var systemInstructions: Boolean? = null

    @Volatile private var download: Job? = null

    @Synchronized
    private fun model(): GenerativeModel = client ?: Generation.getClient().also { client = it }

    @PluginMethod
    fun getAvailability(call: PluginCall) {
        scope.launch {
            call.resolve(JSObject().put("status", status()))
        }
    }

    @PluginMethod
    fun downloadModel(call: PluginCall) {
        if (download?.isActive == true) {
            return call.reject("The model is already downloading.", "GENERATION_IN_PROGRESS")
        }
        download = scope.launch {
            try {
                var total = 0L
                model().download().collect { status ->
                    when (status) {
                        is DownloadStatus.DownloadStarted -> total = status.bytesToDownload
                        is DownloadStatus.DownloadProgress -> if (total > 0) {
                            val progress = (status.totalBytesDownloaded.toDouble() / total).coerceIn(0.0, 1.0)
                            notifyListeners("downloadProgress", JSObject().put("progress", progress))
                        }
                        is DownloadStatus.DownloadFailed -> throw status.e
                        else -> Unit
                    }
                }
                notifyListeners("downloadProgress", JSObject().put("progress", 1.0))
                call.resolve()
            } catch (error: CancellationException) {
                call.reject("The download was canceled.", "GENERATION_CANCELED")
            } catch (error: Throwable) {
                call.reject(error.message ?: "The download failed.", "GENERATION_FAILED")
            } finally {
                download = null
                notifyListeners("availabilityChange", JSObject().put("status", status()))
            }
        }
    }

    @PluginMethod
    fun createChat(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrEmpty()) return call.reject("The chat needs an id.", "INVALID_ARGUMENT")
        val chat = Chat(
            Conversation(
                instructions = call.getString("instructions"),
                maxOutputTokens = call.getInt("maxOutputTokens"),
                temperature = call.getFloat("temperature")
            )
        )
        if (chats.putIfAbsent(id, chat) != null) {
            return call.reject("A chat with id \"$id\" already exists.", "CHAT_ALREADY_EXISTS")
        }
        call.resolve()
    }

    @PluginMethod
    fun deleteChat(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The chat needs an id.", "INVALID_ARGUMENT")
        chats.remove(id)?.job?.cancel()
        call.resolve()
    }

    @PluginMethod
    fun generate(call: PluginCall) {
        val chatId = call.getString("chatId") ?: return call.reject("The chat needs an id.", "INVALID_ARGUMENT")
        val prompt = call.getString("prompt") ?: return call.reject("The prompt is empty.", "INVALID_ARGUMENT")
        val chat = chats[chatId] ?: return call.reject("There is no chat with id \"$chatId\".", "CHAT_NOT_FOUND")
        val stream = call.getBoolean("stream", false) ?: false
        val conversation = chat.conversation
        val maxOutputTokens = call.getInt("maxOutputTokens") ?: conversation.maxOutputTokens
        val temperature = call.getFloat("temperature") ?: conversation.temperature
        synchronized(chat) {
            if (chat.job?.isActive == true) {
                return call.reject("The chat is still answering.", "GENERATION_IN_PROGRESS")
            }
            chat.job = scope.launch {
                try {
                    val request = request(conversation, prompt, maxOutputTokens, temperature)
                    val text = if (stream) {
                        val answer = StringBuilder()
                        model().generateContentStream(request).collect { response ->
                            val piece = response.candidates.firstOrNull()?.text.orEmpty()
                            if (piece.isNotEmpty()) {
                                answer.append(piece)
                                notifyListeners("textChunk", JSObject().put("chatId", chatId).put("text", piece))
                            }
                        }
                        answer.toString()
                    } else {
                        model().generateContent(request).candidates.firstOrNull()?.text.orEmpty()
                    }
                    conversation.record(prompt, text)
                    call.resolve(JSObject().put("text", text))
                } catch (error: CancellationException) {
                    call.reject("The generation was canceled.", "GENERATION_CANCELED")
                } catch (error: GenAiException) {
                    val code = if (error.errorCode == GenAiException.ErrorCode.BUSY) "GENERATION_IN_PROGRESS" else "GENERATION_FAILED"
                    call.reject(error.message ?: "Gemini Nano failed (error ${error.errorCode}).", code)
                } catch (error: Throwable) {
                    call.reject(error.message ?: "Gemini Nano failed.", "GENERATION_FAILED")
                }
            }
        }
    }

    @PluginMethod
    fun cancelGeneration(call: PluginCall) {
        val chatId = call.getString("chatId") ?: return call.reject("The chat needs an id.", "INVALID_ARGUMENT")
        chats[chatId]?.job?.cancel()
        call.resolve()
    }

    override fun handleOnDestroy() {
        scope.cancel()
        client?.close()
        client = null
    }

    private suspend fun status(): String = try {
        Conversation.statusName(model().checkStatus(), download?.isActive == true)
    } catch (error: Throwable) {
        "unavailable"
    }

    private suspend fun request(
        conversation: Conversation,
        prompt: String,
        maxOutputTokens: Int?,
        temperature: Float?
    ): GenerateContentRequest {
        val history = conversation.history()
        val system = !conversation.instructions.isNullOrBlank() && supportsSystemInstructions()
        val text = if (system) prompt else conversation.withInstructions(prompt, history.isEmpty())
        val contents = history.map { turn ->
            content(if (turn.fromUser) Content.Role.USER else Content.Role.MODEL) { text(turn.text) }
        } + content(Content.Role.USER) { text(text) }
        val builder = GenerateContentRequest.Builder(contents)
        if (system) builder.systemInstruction = SystemInstruction(conversation.instructions!!)
        temperature?.let { builder.temperature = it }
        maxOutputTokens?.let { builder.maxOutputTokens = it }
        return builder.build()
    }

    private suspend fun supportsSystemInstructions(): Boolean {
        systemInstructions?.let { return it }
        val supported = try {
            model().isSystemPromptAvailable()
        } catch (error: Throwable) {
            false
        }
        systemInstructions = supported
        return supported
    }
}
