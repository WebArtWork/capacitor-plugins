package work.webart.capacitorjs.plugins.llm

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ConversationTest {
    @Test
    fun mapsStatuses() {
        assertEquals("unavailable", Conversation.statusName(0, false))
        assertEquals("downloadable", Conversation.statusName(1, false))
        assertEquals("downloading", Conversation.statusName(1, true))
        assertEquals("downloading", Conversation.statusName(2, false))
        assertEquals("available", Conversation.statusName(3, false))
    }

    @Test
    fun keepsTheLatestTurnsStartingWithTheUser() {
        val conversation = Conversation(null, null, null)
        repeat(15) { conversation.record("q$it", "a$it") }
        val history = conversation.history()
        assertTrue(history.size <= Conversation.MAX_TURNS)
        assertTrue(history.first().fromUser)
        assertEquals("a14", history.last().text)
    }

    @Test
    fun putsInstructionsInFrontOfTheFirstPromptOnly() {
        val conversation = Conversation("Be short.", null, null)
        assertEquals("Be short.\n\nHi", conversation.withInstructions("Hi", true))
        assertEquals("Hi", conversation.withInstructions("Hi", false))
        assertEquals("Hi", Conversation(null, null, null).withInstructions("Hi", true))
    }
}
