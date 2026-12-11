package work.webart.capacitorjs.plugins.llm

/** One chat on the device: its settings and what was said so far. Plain Kotlin, so it is unit tested. */
class Conversation(
    val instructions: String?,
    val maxOutputTokens: Int?,
    val temperature: Float?
) {
    data class Turn(val fromUser: Boolean, val text: String)

    private val turns = ArrayList<Turn>()

    /**
     * The turns to send with the next prompt. Gemini Nano has a small context (about 4,000 tokens) and a turn limit,
     * so only the latest [MAX_TURNS] are kept, starting with a user turn.
     */
    fun history(): List<Turn> {
        var start = maxOf(0, turns.size - MAX_TURNS)
        while (start < turns.size && !turns[start].fromUser) start++
        return turns.subList(start, turns.size).toList()
    }

    /** Records a finished exchange. A failed or canceled one is not recorded. */
    fun record(prompt: String, answer: String) {
        turns.add(Turn(true, prompt))
        turns.add(Turn(false, answer))
    }

    /** The prompt with the instructions in front, for models that take no system instruction. */
    fun withInstructions(prompt: String, firstTurn: Boolean): String =
        if (instructions.isNullOrBlank() || !firstTurn) prompt else "$instructions\n\n$prompt"

    companion object {
        const val MAX_TURNS = 20

        /** ML Kit's `FeatureStatus` as the plugin's availability status. */
        fun statusName(status: Int, downloading: Boolean): String = when (status) {
            3 -> "available"
            2 -> "downloading"
            1 -> if (downloading) "downloading" else "downloadable"
            else -> "unavailable"
        }
    }
}
