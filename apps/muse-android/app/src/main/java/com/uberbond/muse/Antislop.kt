package com.uberbond.muse

/**
 * Phrases the native sampler is never allowed to produce. When the model starts one, generation
 * backtracks and resamples (Paech et al., "Antislop", arXiv 2510.15061).
 *
 * Two lists:
 *  - PROSE: the stock phrases that make AI text sound like AI.
 *  - TROPES: the stock *ideas* small models fall back on when asked to be creative. The Muse bench
 *    (Dec 2026) showed 12B models drifting to space mirrors, nanobots, AR and blockchain; banning the
 *    words forces the model off those rails and onto real mechanisms.
 * Any banned term that appears in the user's own topic is lifted, so asking about an AR startup still works.
 */
object Antislop {
    val PROSE = listOf(
        "tapestry", "testament to", "delve", "delves", "delving", "it's important to note", "it is important to note",
        "game-changer", "game changer", "revolutionize", "revolutionizes", "revolutionizing", "cutting-edge",
        "seamlessly", "seamless", "unleash", "unlock the potential", "in today's", "ever-evolving", "embark",
        "symphony of", "a dance of", "vibrant", "bustling", "realm of", "harness the power", "paradigm shift",
        "synergy", "leverage the power", "imagine a world", "picture this", "in conclusion", "nestled",
    )
    val TROPES = listOf(
        "blockchain", "nft", "nfts", "metaverse", "augmented reality", "virtual reality", "ar app", "vr app",
        "nanobot", "nanobots", "nanotech", "quantum", "hologram", "holographic", "ai-powered", "ai-driven",
        "gamified", "gamification", "interstellar", "galactic", "black hole", "black holes", "time travel",
        "telepathy", "telepathic", "teleport", "sentient", "space mirror", "space mirrors", "orbital mirror",
        "smart glasses", "crypto token", "dao", "mind upload", "brain chip", "neural implant",
    )

    fun forTopic(topic: String, prose: Boolean, tropes: Boolean, extra: String): List<String> {
        val t = " " + topic.lowercase() + " "
        val all = (if (prose) PROSE else emptyList()) + (if (tropes) TROPES else emptyList()) +
            extra.split('\n', ',').map { it.trim().lowercase() }.filter { it.length >= 2 }
        return all.distinct().filter { term -> term.split(' ', '-').none { w -> w.length >= 2 && Regex("\\b${Regex.escape(w)}\\b").containsMatchIn(t) } }
    }
}
