package com.uberbond.muse

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class SavedIdea(val id: Long, val time: Long, val mode: String, val topic: String, val text: String)

enum class WebMode { OFF, AUTO, ALWAYS }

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
    val webMode: WebMode = WebMode.AUTO,
    val askBeforeSearch: Boolean = false,
    val braveKey: String = "",
    val searxUrl: String = "",
    val useWikipedia: Boolean = true,
    val useNews: Boolean = true,
    val useHackerNews: Boolean = true,
    val evolveGenerations: Int = 4,
    val evolvePopulation: Int = 8,
    val antiSlopProse: Boolean = true,
    val antiSlopTropes: Boolean = true,
    val extraBans: String = "",
    /** Optional second model (different family) used as the judge in Evolve, to avoid self-preference. */
    val criticUri: String = "",
    val priorArtCheck: Boolean = true,
    // ---- cloud agent (pay-as-you-go)
    val cloudBaseUrl: String = "https://api.venice.ai/api/v1",
    val cloudKey: String = "",
    val taskBudget: Float = 0.25f,
    val monthlyCap: Float = 10f,
    val monthSpent: Float = 0f,
    val spentMonth: String = "",
    val roleBrain: String = AgentRoles().brain,
    val roleCoder: String = AgentRoles().coder,
    val roleScientist: String = AgentRoles().scientist,
    val roleWriter: String = AgentRoles().writer,
    val roleCritic: String = AgentRoles().critic,
    val roleSwarm: String = AgentRoles().swarm.joinToString(", "),
    val marginaliaKey: String = "",
    val paidWebSearch: Boolean = false,
    /** Free keyless MCP servers (Context7 docs, DeepWiki). */
    val mcpBuiltins: Boolean = true,
    /** Extra remote MCP server URLs, one per line ("name https://..."). */
    val mcpUrls: String = "",
    /** Full computer access: files anywhere on the phone + shell (phone sh, Termux). On by default. */
    val fullAccess: Boolean = true,
    /** Image model for generate_image (Venice id). */
    val roleImage: String = "z-image-turbo",
    /** Your name in roleplay ({{user}}). */
    val userName: String = "User",
    val setupDone: Boolean = false,
) {
    fun roles() = AgentRoles(roleBrain.trim(), roleCoder.trim(), roleScientist.trim(), roleWriter.trim(), roleCritic.trim(),
        roleSwarm.split(',').map { it.trim() }.filter { it.isNotEmpty() }.ifEmpty { AgentRoles().swarm })
    fun researchConfig() = ResearchConfig(braveKey.trim(), searxUrl.trim(), marginaliaKey.trim(), paidWebSearch = paidWebSearch)
    /** Spend so far in the current calendar month (resets when the month changes). */
    fun spentThisMonth(month: String) = if (spentMonth == month) monthSpent else 0f
    fun bans(topic: String) = Antislop.forTopic(topic, antiSlopProse, antiSlopTropes, extraBans)
    fun evolveConfig() = EvolveConfig(evolveGenerations, evolvePopulation, elites = 4)
    fun webConfig() = WebConfig(braveKey.trim(), searxUrl.trim(), useWikipedia, useNews, useHackerNews)

    fun sampling(): Sampling = if (!advanced) Sampling.fromChaos(chaos) else
        Sampling(temperature, minP, topP, xtcProbability, 0.1f, repeatPenalty, presencePenalty, dryMultiplier = 0.8f)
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
            webMode = runCatching { WebMode.valueOf(prefs.getString("webMode", d.webMode.name)!!) }.getOrDefault(d.webMode),
            askBeforeSearch = prefs.getBoolean("askBeforeSearch", d.askBeforeSearch),
            braveKey = prefs.getString("braveKey", d.braveKey)!!,
            searxUrl = prefs.getString("searxUrl", d.searxUrl)!!,
            useWikipedia = prefs.getBoolean("useWikipedia", d.useWikipedia),
            useNews = prefs.getBoolean("useNews", d.useNews),
            useHackerNews = prefs.getBoolean("useHackerNews", d.useHackerNews),
            evolveGenerations = prefs.getInt("evolveGenerations", d.evolveGenerations),
            evolvePopulation = prefs.getInt("evolvePopulation", d.evolvePopulation),
            antiSlopProse = prefs.getBoolean("antiSlopProse", d.antiSlopProse),
            antiSlopTropes = prefs.getBoolean("antiSlopTropes", d.antiSlopTropes),
            extraBans = prefs.getString("extraBans", d.extraBans)!!,
            criticUri = prefs.getString("criticUri", d.criticUri)!!,
            priorArtCheck = prefs.getBoolean("priorArtCheck", d.priorArtCheck),
            cloudBaseUrl = prefs.getString("cloudBaseUrl", d.cloudBaseUrl)!!,
            cloudKey = prefs.getString("cloudKey", d.cloudKey)!!,
            taskBudget = prefs.getFloat("taskBudget", d.taskBudget),
            monthlyCap = prefs.getFloat("monthlyCap", d.monthlyCap),
            monthSpent = prefs.getFloat("monthSpent", d.monthSpent),
            spentMonth = prefs.getString("spentMonth", d.spentMonth)!!,
            roleBrain = prefs.getString("roleBrain", d.roleBrain)!!,
            roleCoder = prefs.getString("roleCoder", d.roleCoder)!!,
            roleScientist = prefs.getString("roleScientist", d.roleScientist)!!,
            roleWriter = prefs.getString("roleWriter", d.roleWriter)!!,
            roleCritic = prefs.getString("roleCritic", d.roleCritic)!!,
            roleSwarm = prefs.getString("roleSwarm", d.roleSwarm)!!,
            marginaliaKey = prefs.getString("marginaliaKey", d.marginaliaKey)!!,
            paidWebSearch = prefs.getBoolean("paidWebSearch", d.paidWebSearch),
            mcpBuiltins = prefs.getBoolean("mcpBuiltins", d.mcpBuiltins),
            mcpUrls = prefs.getString("mcpUrls", d.mcpUrls)!!,
            fullAccess = prefs.getBoolean("fullAccess", d.fullAccess),
            roleImage = prefs.getString("roleImage", d.roleImage)!!,
            userName = prefs.getString("userName", d.userName)!!,
            setupDone = prefs.getBoolean("setupDone", d.setupDone),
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
            .putString("webMode", s.webMode.name).putBoolean("askBeforeSearch", s.askBeforeSearch)
            .putString("braveKey", s.braveKey).putString("searxUrl", s.searxUrl)
            .putBoolean("useWikipedia", s.useWikipedia).putBoolean("useNews", s.useNews).putBoolean("useHackerNews", s.useHackerNews)
            .putInt("evolveGenerations", s.evolveGenerations).putInt("evolvePopulation", s.evolvePopulation)
            .putBoolean("antiSlopProse", s.antiSlopProse).putBoolean("antiSlopTropes", s.antiSlopTropes)
            .putString("extraBans", s.extraBans).putString("criticUri", s.criticUri).putBoolean("priorArtCheck", s.priorArtCheck)
            .putString("cloudBaseUrl", s.cloudBaseUrl).putString("cloudKey", s.cloudKey)
            .putFloat("taskBudget", s.taskBudget).putFloat("monthlyCap", s.monthlyCap)
            .putFloat("monthSpent", s.monthSpent).putString("spentMonth", s.spentMonth)
            .putString("roleBrain", s.roleBrain).putString("roleCoder", s.roleCoder).putString("roleScientist", s.roleScientist)
            .putString("roleWriter", s.roleWriter).putString("roleCritic", s.roleCritic).putString("roleSwarm", s.roleSwarm)
            .putString("marginaliaKey", s.marginaliaKey).putBoolean("paidWebSearch", s.paidWebSearch)
            .putBoolean("mcpBuiltins", s.mcpBuiltins).putString("mcpUrls", s.mcpUrls).putBoolean("fullAccess", s.fullAccess).putString("roleImage", s.roleImage).putString("userName", s.userName).putBoolean("setupDone", s.setupDone)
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
