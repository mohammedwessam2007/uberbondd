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
private:
    struct llama_model * model_ = nullptr;
    struct llama_context * ctx_ = nullptr;
    std::string desc_;
};

// Length of the longest prefix of s that ends on a UTF-8 character boundary.
size_t muse_utf8_complete_prefix(const std::string & s);
