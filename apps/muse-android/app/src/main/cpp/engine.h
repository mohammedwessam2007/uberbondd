// Muse on-device engine: thin, stateless wrapper over llama.cpp.
#pragma once
#include <functional>
#include <string>
#include <vector>

struct MuseMessage { std::string role, content; };

struct MuseSampling {
    float temperature = 1.1f;
    float min_p = 0.05f;
    float top_p = 1.0f;
    float xtc_probability = 0.0f;   // "exclude top choices": pushes away from the most obvious token
    float xtc_threshold = 0.1f;
    float repeat_penalty = 1.05f;
    float presence_penalty = 0.3f;   // discourages reusing the same words/ideas
    float dry_multiplier = 0.0f;     // DRY: penalises repeating earlier token sequences (0 = off)
    float dry_base = 1.75f;
    int   dry_allowed_length = 2;
    float top_n_sigma = 0.0f;        // keep tokens within n std-devs of the top logit (0 = off)
    // Anti-slop: phrases that must never appear. When one is produced, generation backtracks to where it
    // started, bans that token there and resamples (Paech et al., "Antislop", 2025). Case-insensitive,
    // matched on word boundaries. Covers both prose slop and overused idea tropes.
    std::vector<std::string> banned;
    bool  no_think = true;           // skip the reasoning phase of thinking models
    int   max_tokens = 1024;
    unsigned int seed = 0xFFFFFFFF; // random
};

class MuseEngine {
public:
    ~MuseEngine();
    // Returns empty string on success, otherwise an error message.
    std::string load(const std::string & path, int n_ctx, int n_threads);
    // Streams complete UTF-8 chunks to on_text; return false from on_text to stop.
    // Returns empty string on success, otherwise an error message.
    std::string generate(const std::vector<MuseMessage> & msgs, const MuseSampling & s,
                         const std::function<bool(const std::string &)> & on_text);
    bool loaded() const { return model_ != nullptr; }
    std::string description() const;
    int last_backtracks() const { return backtracks_; }
private:
    struct llama_model * model_ = nullptr;
    struct llama_context * ctx_ = nullptr;
    std::string desc_;
    int backtracks_ = 0;
};

// Length of the longest prefix of s that ends on a UTF-8 character boundary.
size_t muse_utf8_complete_prefix(const std::string & s);

// Finds the earliest banned phrase occurrence (lower-cased phrases) whose match ends at or after `from`
// and is followed by a non-word char (so "ar" never matches inside "art"). Returns start offset or npos.
// `text` must already be lower-cased ASCII-wise. A match ending exactly at text end is not reported yet.
size_t muse_find_banned(const std::string & text, const std::vector<std::string> & banned, size_t from);
