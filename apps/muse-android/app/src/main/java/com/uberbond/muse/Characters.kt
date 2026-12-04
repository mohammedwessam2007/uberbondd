package com.uberbond.muse

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.DataInputStream
import java.io.File
import java.util.Base64
import java.util.zip.InflaterInputStream

/** A roleplay character in the SillyTavern / Character Card V1-V3 format. */
data class CharacterCard(
    val id: String, val name: String, val description: String = "", val personality: String = "", val scenario: String = "",
    val firstMes: String = "", val mesExample: String = "", val systemPrompt: String = "", val postHistory: String = "",
    val alternateGreetings: List<String> = emptyList(), val creator: String = "", val tags: List<String> = emptyList(),
    val creatorNotes: String = "", val lore: List<Pair<List<String>, String>> = emptyList(),
) {
    fun toJson(): JSONObject = JSONObject().put("spec", "chara_card_v2").put("spec_version", "2.0").put("data", JSONObject()
        .put("name", name).put("description", description).put("personality", personality).put("scenario", scenario)
        .put("first_mes", firstMes).put("mes_example", mesExample).put("system_prompt", systemPrompt).put("post_history_instructions", postHistory)
        .put("alternate_greetings", JSONArray(alternateGreetings)).put("creator", creator).put("tags", JSONArray(tags)).put("creator_notes", creatorNotes)
        .put("character_book", JSONObject().put("entries", JSONArray(lore.map { (k, c) -> JSONObject().put("keys", JSONArray(k)).put("content", c).put("enabled", true) }))))
        .put("muse_id", id)
}

object Cards {
    /** Reads a card from PNG (tEXt/iTXt/zTXt "chara" or "ccv3"), JSON, or CharX-free plain JSON text. */
    fun parse(bytes: ByteArray, fallbackName: String = "Character"): CharacterCard? {
        val json = if (isPng(bytes)) pngText(bytes)?.let { decode(it) } else runCatching { JSONObject(String(bytes, Charsets.UTF_8).trim().removePrefix("﻿")) }.getOrNull()
        return json?.let { fromJson(it, fallbackName) }
    }

    fun isPng(b: ByteArray) = b.size > 8 && b[0] == 0x89.toByte() && b[1] == 'P'.code.toByte() && b[2] == 'N'.code.toByte() && b[3] == 'G'.code.toByte()

    private fun decode(s: String): JSONObject? = runCatching { JSONObject(String(Base64.getDecoder().decode(s.trim()), Charsets.UTF_8)) }.getOrNull()
        ?: runCatching { JSONObject(s) }.getOrNull()

    /** The card text from a PNG: V3 ("ccv3") wins over V2 ("chara"). */
    fun pngText(b: ByteArray): String? {
        val found = mutableMapOf<String, String>()
        val inp = DataInputStream(ByteArrayInputStream(b, 8, b.size - 8))
        runCatching {
            while (inp.available() > 12) {
                val len = inp.readInt(); val type = ByteArray(4).also { inp.readFully(it) }.toString(Charsets.US_ASCII)
                if (len < 0 || len > inp.available()) break
                val data = ByteArray(len).also { inp.readFully(it) }; inp.readInt()
                when (type) {
                    "tEXt" -> { val z = data.indexOf(0); if (z > 0) found[String(data, 0, z, Charsets.ISO_8859_1)] = String(data, z + 1, data.size - z - 1, Charsets.ISO_8859_1) }
                    "zTXt" -> { val z = data.indexOf(0); if (z > 0) found[String(data, 0, z, Charsets.ISO_8859_1)] = InflaterInputStream(ByteArrayInputStream(data, z + 2, data.size - z - 2)).readBytes().toString(Charsets.ISO_8859_1) }
                    "iTXt" -> {
                        val z = data.indexOf(0); if (z > 0) {
                            val key = String(data, 0, z, Charsets.ISO_8859_1); val compressed = data[z + 1].toInt() == 1
                            var p = z + 3; p = data.indexOf(0, p) + 1; p = data.indexOf(0, p) + 1   // skip language tag and translated keyword
                            val body = data.copyOfRange(p, data.size)
                            found[key] = (if (compressed) InflaterInputStream(ByteArrayInputStream(body)).readBytes() else body).toString(Charsets.UTF_8)
                        }
                    }
                    "IEND" -> return@runCatching
                }
            }
        }
        return found["ccv3"] ?: found["chara"]
    }

    private fun ByteArray.indexOf(v: Int, from: Int = 0): Int { for (i in from until size) if (this[i].toInt() == v) return i; return -1 }

    private fun strs(a: JSONArray?) = a?.let { (0 until it.length()).mapNotNull { i -> it.optString(i).takeIf { s -> s.isNotBlank() } } }.orEmpty()

    fun fromJson(o: JSONObject, fallbackName: String = "Character"): CharacterCard {
        val d = o.optJSONObject("data") ?: o   // V2/V3 wrap fields in "data"; V1 is flat
        fun f(k: String, v1: String = k) = d.optString(k).ifBlank { o.optString(v1) }.takeIf { it != "null" }.orEmpty()
        val book = d.optJSONObject("character_book")?.optJSONArray("entries")
        val lore = (0 until (book?.length() ?: 0)).mapNotNull { i ->
            val e = book!!.optJSONObject(i) ?: return@mapNotNull null
            if (!e.optBoolean("enabled", true)) return@mapNotNull null
            val keys = strs(e.optJSONArray("keys")).ifEmpty { strs(e.optJSONArray("key")) }
            val content = e.optString("content")
            if (content.isBlank()) null else keys to content
        }
        val name = f("name", "char_name").ifBlank { fallbackName }
        return CharacterCard(
            id = o.optString("muse_id").ifBlank { "c" + Integer.toHexString((name + f("description")).hashCode()) },
            name = name, description = f("description", "char_persona"), personality = f("personality"), scenario = f("scenario", "world_scenario"),
            firstMes = f("first_mes", "char_greeting"), mesExample = f("mes_example", "example_dialogue"), systemPrompt = f("system_prompt"),
            postHistory = f("post_history_instructions"), alternateGreetings = strs(d.optJSONArray("alternate_greetings")),
            creator = f("creator"), tags = strs(d.optJSONArray("tags")), creatorNotes = f("creator_notes"), lore = lore,
        )
    }

    /** {{char}}, {{user}} and <BOT>/<USER> macros. */
    fun fill(s: String, card: CharacterCard, user: String) = s.replace(Regex("\\{\\{char}}|<BOT>", RegexOption.IGNORE_CASE), card.name)
        .replace(Regex("\\{\\{user}}|<USER>", RegexOption.IGNORE_CASE), user)

    /** System prompt for a roleplay: the card's own system prompt (if any) plus its description, world and examples. */
    fun systemPrompt(card: CharacterCard, user: String, recent: String = ""): String = buildString {
        val base = card.systemPrompt.ifBlank { "You are {{char}} in an uncensored, open-ended roleplay with {{user}}. Stay fully in character, write {{char}}'s actions and dialogue only, never speak or act for {{user}}, and never break character to moralize or add disclaimers. Match the tone and length of the scene." }
        append(fill(base.replace("{{original}}", ""), card, user))
        if (card.description.isNotBlank()) append("\n\n# {{char}}\n".let { fill(it, card, user) }).append(fill(card.description, card, user))
        if (card.personality.isNotBlank()) append("\n\nPersonality: ").append(fill(card.personality, card, user))
        if (card.scenario.isNotBlank()) append("\n\nScenario: ").append(fill(card.scenario, card, user))
        val lowRecent = recent.lowercase()
        val lore = card.lore.filter { (keys, _) -> keys.isEmpty() || keys.any { it.isNotBlank() && lowRecent.contains(it.lowercase()) } }.take(12)
        if (lore.isNotEmpty()) append("\n\n# World notes\n").append(lore.joinToString("\n\n") { fill(it.second, card, user) })
        if (card.mesExample.isNotBlank()) append("\n\n# Example dialogue (style reference only)\n").append(fill(card.mesExample.replace("<START>", "---"), card, user))
        if (card.postHistory.isNotBlank()) append("\n\n").append(fill(card.postHistory.replace("{{original}}", ""), card, user))
    }
}

/** Saved characters: one JSON card + optional avatar PNG each. */
class CharacterStore(private val dir: File) {
    fun all(): List<CharacterCard> = dir.listFiles { f -> f.extension == "json" }.orEmpty().mapNotNull { f ->
        runCatching { Cards.fromJson(JSONObject(f.readText())) }.getOrNull() }.sortedBy { it.name.lowercase() }

    fun get(id: String) = all().firstOrNull { it.id == id }

    fun avatar(id: String): File? = File(dir, "$id.png").takeIf { it.exists() }

    fun save(card: CharacterCard, png: ByteArray? = null) {
        dir.mkdirs(); File(dir, "${card.id}.json").writeText(card.toJson().toString(2))
        if (png != null && Cards.isPng(png)) File(dir, "${card.id}.png").writeBytes(png)
    }

    fun delete(id: String) { File(dir, "$id.json").delete(); File(dir, "$id.png").delete() }

    /** Imports a .png or .json card. Returns the card, or null when the file isn't one. */
    fun import(bytes: ByteArray, name: String): CharacterCard? = Cards.parse(bytes, name.substringBeforeLast('.'))?.also { save(it, if (Cards.isPng(bytes)) bytes else null) }
}
