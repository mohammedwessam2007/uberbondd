package com.uberbond.muse

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class SavedIdea(val id: Long, val time: Long, val mode: String, val topic: String, val text: String)

data class Settings(
    val modelUri: String = "",
    val modelPath: String = "",
    val contextSize: Int = 4096,
    val threads: Int = 6,
    val maxTokens: Int = 1200,
    val chaos: Float = 0.6f,
    val advanced: Boolean = false,
    val temperature: Float = 1.2f,
    val minP: Float = 0.05f,
    val topP: Float = 1.0f,
    val xtcProbability: Float = 0.3f,
    val repeatPenalty: Float = 1.05f,
    val presencePenalty: Float = 0.4f,
    val persona: String = Prompts.DEFAULT_PERSONA,
    val customDomains: String = "",
    val secureScreen: Boolean = true,
    val biometricLock: Boolean = false,
) {
    fun sampling(): Sampling = if (!advanced) Sampling.fromChaos(chaos) else
        Sampling(temperature, minP, topP, xtcProbability, 0.1f, repeatPenalty, presencePenalty)
}

/** Everything lives in the app's private storage. Nothing is synced or backed up. */
class Store(private val ctx: Context) {
    private val prefs = ctx.getSharedPreferences("muse", Context.MODE_PRIVATE)
    private val vaultFile = File(ctx.filesDir, "vault.json")

    fun loadSettings(): Settings {
        val d = Settings()
        return Settings(
            modelUri = prefs.getString("modelUri", d.modelUri)!!,
            modelPath = prefs.getString("modelPath", d.modelPath)!!,
            contextSize = prefs.getInt("contextSize", d.contextSize),
            threads = prefs.getInt("threads", d.threads),
            maxTokens = prefs.getInt("maxTokens", d.maxTokens),
            chaos = prefs.getFloat("chaos", d.chaos),
            advanced = prefs.getBoolean("advanced", d.advanced),
            temperature = prefs.getFloat("temperature", d.temperature),
            minP = prefs.getFloat("minP", d.minP),
            topP = prefs.getFloat("topP", d.topP),
            xtcProbability = prefs.getFloat("xtc", d.xtcProbability),
            repeatPenalty = prefs.getFloat("repeat", d.repeatPenalty),
            presencePenalty = prefs.getFloat("presence", d.presencePenalty),
            persona = prefs.getString("persona", d.persona)!!,
            customDomains = prefs.getString("customDomains", d.customDomains)!!,
            secureScreen = prefs.getBoolean("secureScreen", d.secureScreen),
            biometricLock = prefs.getBoolean("biometricLock", d.biometricLock),
        )
    }

    fun saveSettings(s: Settings) {
        prefs.edit()
            .putString("modelUri", s.modelUri).putString("modelPath", s.modelPath)
            .putInt("contextSize", s.contextSize).putInt("threads", s.threads).putInt("maxTokens", s.maxTokens)
            .putFloat("chaos", s.chaos).putBoolean("advanced", s.advanced)
            .putFloat("temperature", s.temperature).putFloat("minP", s.minP).putFloat("topP", s.topP)
            .putFloat("xtc", s.xtcProbability).putFloat("repeat", s.repeatPenalty).putFloat("presence", s.presencePenalty)
            .putString("persona", s.persona).putString("customDomains", s.customDomains)
            .putBoolean("secureScreen", s.secureScreen).putBoolean("biometricLock", s.biometricLock)
            .apply()
    }

    fun loadVault(): List<SavedIdea> = try {
        val arr = JSONArray(vaultFile.readText())
        (0 until arr.length()).map {
            val o = arr.getJSONObject(it)
            SavedIdea(o.getLong("id"), o.getLong("time"), o.getString("mode"), o.getString("topic"), o.getString("text"))
        }
    } catch (_: Exception) {
        emptyList()
    }

    fun saveVault(items: List<SavedIdea>) {
        val arr = JSONArray()
        items.forEach {
            arr.put(JSONObject().put("id", it.id).put("time", it.time).put("mode", it.mode).put("topic", it.topic).put("text", it.text))
        }
        val tmp = File(vaultFile.path + ".tmp")
        tmp.writeText(arr.toString())
        tmp.renameTo(vaultFile)
    }
}
