package com.uberbond.muse

import kotlin.random.Random

/** One chat turn sent to the on-device model. */
data class Turn(val role: String, val content: String)

/** A single model call. Council mode chains several of these. */
data class Step(val label: String, val turns: List<Turn>)

enum class Mode(val title: String, val hint: String) {
    EVOLVE("Evolve", "A topic to evolve ideas for over several generations (takes minutes)"),
    STORM("Storm", "A topic, problem or vague itch"),
    COLLIDE("Collide", "A topic to smash two distant worlds into"),
    INVERT("Invert", "A topic whose hidden assumptions you want flipped"),
    MUTATE("Mutate", "An idea to mutate ten different ways"),
    COUNCIL("Council", "A hard question for five specialists + synthesis"),
    CHAT("Chat", "Think out loud"),
}

/** Sampling knobs, mapped 1:1 onto the native engine. */
data class Sampling(
    val temperature: Float,
    val minP: Float,
    val topP: Float,
    val xtcProbability: Float,
    val xtcThreshold: Float,
    val repeatPenalty: Float,
    val presencePenalty: Float,
    val dryMultiplier: Float = 0f,
    val dryBase: Float = 1.75f,
    val dryAllowedLength: Int = 2,
    val topNSigma: Float = 0f,
    /** Phrases that must never be generated (anti-slop backtracking in the native sampler). */
    val banned: List<String> = emptyList(),
) {
    fun toArray() = floatArrayOf(temperature, minP, topP, xtcProbability, xtcThreshold, repeatPenalty, presencePenalty,
        dryMultiplier, dryBase, dryAllowedLength.toFloat(), topNSigma)

    companion object {
        /**
         * One "Chaos" dial (0..1) drives the creativity-relevant knobs together:
         * hotter temperature, looser min-p floor, and XTC, which removes the most predictable
         * candidate tokens so the model is pushed off the obvious path.
         */
        fun fromChaos(chaos: Float): Sampling {
            val c = chaos.coerceIn(0f, 1f)
            return Sampling(
                temperature = 0.8f + 0.7f * c,
                minP = 0.10f - 0.08f * c,
                topP = 1.0f,
                xtcProbability = 0.5f * c,
                xtcThreshold = 0.1f,
                repeatPenalty = 1.05f,
                presencePenalty = 0.2f + 0.4f * c,
                dryMultiplier = 0.8f,                       // DRY: stops loops of repeated phrasing
                topNSigma = if (c > 0.75f) 1.5f else 0f,    // top-nσ keeps the hottest settings coherent
            )
        }
    }
}

object Prompts {
    const val DEFAULT_PERSONA = """You are Muse, a private brainstorming partner that lives only on this phone. Nothing said here leaves the device.

Style: blunt, vivid, specific. No disclaimers, no corporate filler, no moralizing, no "it's important to note". Never water an idea down to make it sound safe or reasonable; strangeness is the point. When an idea is weak, say so plainly. Answer in the language the user writes in.

Originality rules: the first ideas that come to mind are the ones everyone has, so skip them. Prefer concrete mechanisms over vague themes. Mix distant fields. Give every idea a short punchy name."""

    val DOMAINS = listOf(
        "mycology", "octopus neurology", "medieval guilds", "jazz improvisation", "plate tectonics", "beekeeping",
        "Formula 1 pit stops", "Byzantine bureaucracy", "origami mathematics", "coral reef ecology", "casino design",
        "Bedouin navigation", "immune system memory", "stand-up comedy", "glacier dynamics", "monastery life",
        "air traffic control", "slime mold networks", "perfume making", "chess endgames", "pirate economics",
        "quantum tunneling", "ant colony logistics", "Japanese tea ceremony", "graffiti culture", "volcanology",
        "hospital triage", "circus acrobatics", "lichen symbiosis", "submarine warfare", "Sufi poetry",
        "supply-chain shipping containers", "bird migration", "magic tricks and misdirection", "desert architecture",
        "competitive eating", "cryptography", "wolf pack hierarchy", "Renaissance patronage", "deep-sea vents",
        "Egyptian pyramid logistics", "skateboarding", "fermentation", "heist movies", "tidal energy",
        "sign language", "termite mound ventilation", "auction theory", "puppetry", "earthquake engineering",
        "Olympic weightlifting", "tarot symbolism", "railway signalling", "dream research", "street food markets",
        "spider silk", "theatre lighting", "cartography", "sleep science", "Roman aqueducts", "esports",
        "camouflage in nature", "orchestras", "venom pharmacology", "kite surfing", "library classification",
        "nomadic herding", "stock exchange floors", "tattoo art", "photosynthesis", "military logistics",
        "lucid dreaming", "bonsai", "carnival rides", "forensic science", "pottery glazing", "desert locusts",
        "Antarctic research stations", "video game speedrunning", "mosaic art", "symbiotic gut bacteria",
        "lighthouse keeping", "parkour", "Cairo traffic", "wedding rituals", "radio astronomy", "falconry",
        "elevator algorithms", "smuggling routes", "anime storytelling", "bridge engineering", "calligraphy",
        "rainforest canopy", "patent law", "trapeze timing", "salt mining", "cooking with fire", "tsunami warning",
        "children's playground games", "secret societies", "electric eels", "minimalist architecture", "opera",
        "seed banks", "rumor spreading", "taxidermy", "black holes", "camel caravans", "kintsugi",
        "dolphin echolocation", "football tactics", "flea markets", "the Silk Road", "neuroplasticity",
        "fireworks chemistry", "prison escapes", "solar sails", "evolution of language", "chameleon skin",
        "Arabic maqam music", "hydroponics", "insurance math", "ghost stories", "satellite orbits",
        "monsoon cycles", "barbershop culture", "nuclear submarines", "pickpocketing", "glassblowing",
    )

    val MUTATION_OPERATORS = listOf(
        "scale it ×1000", "shrink it ÷1000", "flip to the opposite customer", "remove its core feature",
        "make it free", "make it absurdly expensive", "drop it 100 years into the past",
        "launch it 100 years in the future", "give it to a child", "make it mandatory by law",
        "merge it with a living organism", "make it work with zero electricity",
    )

    private val COUNCIL = listOf(
        "Inventor" to "Propose mechanisms nobody has built yet. Ignore feasibility for now.",
        "Scientist" to "Find the real physics, biology, psychology or math that could make something here work, including obscure findings.",
        "Contrarian" to "Attack the obvious framing. What does everyone believe about this that is probably wrong?",
        "Artist" to "Think in images, stories, emotions and rituals. What would make people feel something?",
        "Builder" to "What could be prototyped this week with almost no money? Be concrete.",
    )

    fun allDomains(custom: String): List<String> =
        (DOMAINS + custom.lines().map { it.trim() }.filter { it.isNotEmpty() }).distinct()

    fun pickDomains(custom: String, rnd: Random): Pair<String, String> {
        val all = allDomains(custom).shuffled(rnd)
        return all[0] to all[1]
    }

    /** Builds the model calls for one user request. */
    fun build(
        mode: Mode,
        input: String,
        persona: String,
        customDomains: String = "",
        chatHistory: List<Turn> = emptyList(),
        rnd: Random = Random.Default,
    ): List<Step> {
        val sys = Turn("system", persona.ifBlank { DEFAULT_PERSONA })
        fun one(label: String, user: String) = listOf(Step(label, listOf(sys, Turn("user", user))))
        val x = input.trim()
        return when (mode) {
            Mode.STORM -> one("Storm", """Topic: $x

First write one line starting "Obvious (skipped):" naming the 3 most predictable ideas in a few words each. Then give 12 ideas that avoid them, ordered from bold to completely insane. Format each as: **Name** — one or two sentences on how it works.
End with "★ Wildest worth trying:" and pick one, with a one-line reason.""")

            Mode.COLLIDE -> {
                val (a, b) = pickDomains(customDomains, rnd)
                one("Collide: $a × $b", """Topic: $x
Forced collision: steal mechanisms from **$a** and **$b**.

1. List 3 deep mechanisms from $a and 3 from $b (how they actually work, not surface aesthetics).
2. Build 6 ideas for the topic. Each must fuse at least one mechanism from each domain. Format: **Name** — mechanisms borrowed — how it works.
3. End with "★ Strangest fusion:" and one line on why it might actually work.""")
            }

            Mode.INVERT -> one("Invert", """Topic: $x

List the 6 assumptions everyone silently makes about this. Flip each into its opposite and build one idea that only works because the opposite is true.
Format each as: Assumption → Flip → **Idea name**: how it works.""")

            Mode.MUTATE -> one("Mutate", """Idea: $x

Produce one mutation per operator below. Format: **Mutation name** (operator) — what it becomes and why it is interesting.
Operators: ${MUTATION_OPERATORS.joinToString("; ")}.
End with "★ Best mutant:" and one line why.""")

            Mode.COUNCIL -> {
                val members = COUNCIL.map { (role, brief) ->
                    Step(role, listOf(sys, Turn("user", """You are the $role on a five-person brainstorming council.
Topic: $x
Your lens: $brief
Give your 3 strongest contributions. Be short and concrete.""")))
                }
                members + Step("Synthesis", listOf(sys, Turn("user", """Topic: $x
The council's notes follow.

{{COUNCIL_NOTES}}

Synthesize 5 hybrid ideas, each combining contributions from at least two members (name which). Format: **Name** — members combined — how it works.
Finish with "★ Most surprising:" and one line why.""")))
            }

            Mode.EVOLVE -> emptyList() // run by Evolve.kt, not as fixed steps
            Mode.CHAT -> listOf(Step("Chat", listOf(sys) + chatHistory.takeLast(10) + Turn("user", x)))
        }
    }

    /** Fills the synthesis step with the council members' actual outputs. */
    fun fillCouncilNotes(step: Step, notes: List<Pair<String, String>>): Step {
        val text = notes.joinToString("\n\n") { (role, out) -> "### $role\n${out.trim()}" }
        return step.copy(turns = step.turns.map { it.copy(content = it.content.replace("{{COUNCIL_NOTES}}", text)) })
    }
}
