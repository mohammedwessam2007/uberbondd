package com.uberbond.muse

import kotlinx.coroutines.runBlocking
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.nio.file.Files

/** Real run against Venice with a tiny budget. ./gradlew :app:testDebugUnitTest --tests '*LiveAgent*' -PmuseVenice="question" */
class LiveAgentTest {
    @Test fun live() = runBlocking {
        val q = System.getProperty("museVenice").orEmpty()
        assumeTrue(q.isNotBlank() && q != "false")
        val cap = (System.getProperty("museVeniceCap") ?: "0.06").toDouble()
        val budget = Budget(cap)
        val client = CloudClient("https://api.venice.ai/api/v1", "proxy-injected")
        val t0 = System.currentTimeMillis()
        val agent = Agent(client, Research(RealHttp, client, budget = budget), AgentRoles(), budget,
            FileNotes(Files.createTempDirectory("n").toFile()), { e ->
                val s = System.currentTimeMillis() - t0
                when (e) {
                    is AgentEvent.ToolStart -> println("[${s / 1000}s] ${e.agent} -> ${e.name}: ${e.summary}")
                    is AgentEvent.ToolDone -> println("[${s / 1000}s] ${e.agent} <- ${e.name}: ${e.sources.size} sources, ${e.detail.length} chars")
                    is AgentEvent.Say -> println("[${s / 1000}s] ${e.agent}: ${e.text.take(200)}")
                    is AgentEvent.Final -> println("\n=== FINAL (${s / 1000}s, \$" + "%.4f".format(budget.spent) + ") ===\n" + e.text)
                    is AgentEvent.Failed -> println("FAILED: ${e.error}")
                    is AgentEvent.Delta -> print(e.text)
                    is AgentEvent.Thinking -> println("[${s / 1000}s] (thinking)")
                    is AgentEvent.Spend -> {}
                }
            })
        agent.run(emptyList(), q)
        println("TOTAL SPENT \$%.4f".format(budget.spent))
    }
}
