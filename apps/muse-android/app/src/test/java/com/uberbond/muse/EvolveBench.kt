package com.uberbond.muse

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.random.Random

/**
 * Off-device benchmark: runs the REAL Evolve code with a phone-class model served by OpenRouter
 * (same weights you would put on the phone). Run with
 *   ./gradlew :app:testDebugUnitTest --tests '*EvolveBench*' -PmuseBench=<out-dir> -PmuseBenchModel=<openrouter id>
 * Skipped by default.
 */
class EvolveBench {
    private fun call(model: String, turns: List<Turn>, s: Sampling, max: Int): String {
        val body = JSONObject()
            .put("model", model)
            .put("messages", JSONArray(turns.map { JSONObject().put("role", it.role).put("content", it.content) }))
            .put("temperature", s.temperature.toDouble()).put("min_p", s.minP.toDouble()).put("top_p", s.topP.toDouble())
            .put("presence_penalty", s.presencePenalty.toDouble()).put("repetition_penalty", s.repeatPenalty.toDouble())
            .put("max_tokens", max)
            .apply { if (model.contains("qwen3")) put("reasoning", JSONObject().put("enabled", false)) } // phone disables thinking too
            .put("provider", JSONObject().put("require_parameters", true)) // honour min_p like llama.cpp on the phone
        repeat(4) { attempt ->
            try {
                val c = URL("https://openrouter.ai/api/v1/chat/completions").openConnection() as HttpURLConnection
                c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 30_000; c.readTimeout = 180_000
                c.setRequestProperty("Content-Type", "application/json")
                c.setRequestProperty("Authorization", "Bearer proxy-injected")
                c.outputStream.use { it.write(body.toString().toByteArray()) }
                val code = c.responseCode
                val txt = (if (code < 400) c.inputStream else c.errorStream).bufferedReader().readText()
                if (code < 400) return JSONObject(txt).getJSONArray("choices").getJSONObject(0).getJSONObject("message").optString("content", "")
                System.err.println("HTTP $code: ${txt.take(200)}")
            } catch (e: Exception) { System.err.println("err ${e.message}") }
            Thread.sleep(2000L * (attempt + 1))
        }
        return ""
    }

    @Test fun bench() = runBlocking {
        val out = System.getProperty("museBench") ?: ""
        assumeTrue(out.isNotEmpty() && out != "false")
        val model = System.getProperty("museBenchModel") ?: "mistralai/mistral-nemo"
        val topics = File(out, "topics.txt").readLines().filter { it.isNotBlank() }
        val cfg = EvolveConfig(4, 8, 4)
        val chaos = (System.getProperty("museBenchChaos") ?: "0.6").toFloat()
        val tag = System.getProperty("museBenchTag") ?: ""
        val critic = System.getProperty("museBenchCritic").orEmpty().ifBlank { model }
        val bans = System.getProperty("museBenchBans") == "true"
        topics.mapIndexed { i, topic ->
            async(Dispatchers.IO) {
                val llm: Llm = { t, s, m -> call(model, t, s, m) }
                val judge: Llm = { t, s, m -> call(critic, t, s, m) }
                // OpenRouter cannot backtrack, so banned phrases are not enforced here; the phone engine does that.
                val sampling = Sampling.fromChaos(chaos).let { if (bans) it.copy(banned = Antislop.forTopic(topic, true, true, "")) else it }
                val r = Evolve.run(topic, Prompts.DEFAULT_PERSONA, sampling, cfg, llm, rnd = Random(i + 7),
                    progress = { println("[$i] $it") }, judgeLlm = judge)
                val j = JSONObject().put("topic", topic).put("model", model).put("critic", critic).put("archive", r.archiveSize).put("culled", r.culled)
                    .put("finalists", JSONArray(r.ranked.map { JSONObject().put("name", it.name).put("text", it.text)
                        .put("o", it.o).put("v", it.v).put("c", it.c).put("gen", it.gen).put("origin", it.origin) }))
                    .put("development", r.development)
                File(out, "evolve_${model.replace('/', '_')}$tag" + "_$i.json").writeText(j.toString(2))
            }
        }.awaitAll()
        Unit
    }
}
