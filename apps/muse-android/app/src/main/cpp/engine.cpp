#include "engine.h"
#include "llama.h"
#include <algorithm>
#include <cctype>
#include <cmath>
#include <clocale>
#include <cstring>
#include <mutex>

static std::once_flag g_init;

size_t muse_utf8_complete_prefix(const std::string & s) {
    size_t n = s.size();
    // walk back over at most 3 continuation bytes to find the last lead byte
    size_t i = n;
    int back = 0;
    while (i > 0 && back < 4) {
        unsigned char c = (unsigned char) s[i - 1];
        if ((c & 0xC0) != 0x80) {          // lead or ASCII byte at i-1
            size_t need = c < 0x80 ? 1 : (c >> 5) == 0x6 ? 2 : (c >> 4) == 0xE ? 3 : (c >> 3) == 0x1E ? 4 : 1;
            return (n - (i - 1) >= need) ? n : i - 1;
        }
        --i; ++back;
    }
    return n;
}

MuseEngine::~MuseEngine() {
    if (ctx_) llama_free(ctx_);
    if (model_) llama_model_free(model_);
}

std::string MuseEngine::load(const std::string & path, int n_ctx, int n_threads) {
    std::call_once(g_init, [] {
        std::setlocale(LC_NUMERIC, "C");
        llama_log_set([](enum ggml_log_level, const char *, void *) {}, nullptr);
        llama_backend_init();
    });
    if (ctx_) { llama_free(ctx_); ctx_ = nullptr; }
    if (model_) { llama_model_free(model_); model_ = nullptr; }
    llama_model_params mp = llama_model_default_params();
    mp.n_gpu_layers = 0;                      // CPU (NEON) path: reliable on every Android phone
    model_ = llama_model_load_from_file(path.c_str(), mp);
    if (!model_) return "Could not load model file (is it a valid GGUF?)";
    llama_context_params cp = llama_context_default_params();
    cp.n_ctx = n_ctx;
    cp.n_batch = 512;
    cp.n_threads = n_threads;
    cp.n_threads_batch = n_threads;
    ctx_ = llama_init_from_model(model_, cp);
    if (!ctx_) { llama_model_free(model_); model_ = nullptr; return "Not enough memory for this model/context size"; }
    char buf[256];
    llama_model_desc(model_, buf, sizeof(buf));
    desc_ = buf;
    return "";
}

std::string MuseEngine::description() const { return desc_; }

static bool word_char(unsigned char ch) { return ch >= 0x80 || std::isalnum(ch) || ch == '_'; }

size_t muse_find_banned(const std::string & text, const std::vector<std::string> & banned, size_t from) {
    size_t best = std::string::npos;
    for (auto & b : banned) {
        if (b.empty()) continue;
        size_t lo = from >= b.size() + 1 ? from - b.size() - 1 : 0;
        for (size_t at = text.find(b, lo); at != std::string::npos; at = text.find(b, at + 1)) {
            size_t end = at + b.size();
            if (end >= text.size()) break;                                   // not followed by anything yet
            bool left = at == 0 || !word_char((unsigned char) text[at - 1]) || !word_char((unsigned char) b.front());
            bool right = !word_char((unsigned char) text[end]) || !word_char((unsigned char) b.back());
            if (left && right && end >= from && at < best) best = at;
        }
    }
    return best;
}

static std::string lower(std::string s) {
    for (auto & ch : s) if ((unsigned char) ch < 0x80) ch = (char) std::tolower((unsigned char) ch);
    return s;
}

std::string MuseEngine::generate(const std::vector<MuseMessage> & msgs, const MuseSampling & s,
                                 const std::function<bool(const std::string &)> & on_text) {
    backtracks_ = 0;
    if (!model_ || !ctx_) return "No model loaded";
    const llama_vocab * vocab = llama_model_get_vocab(model_);

    std::vector<llama_chat_message> cm;
    for (auto & m : msgs) cm.push_back({m.role.c_str(), m.content.c_str()});
    const char * tmpl = llama_model_chat_template(model_, nullptr);
    std::vector<char> fmt(8192);
    int len = llama_chat_apply_template(tmpl, cm.data(), cm.size(), true, fmt.data(), fmt.size());
    if (len > (int) fmt.size()) {
        fmt.resize(len);
        len = llama_chat_apply_template(tmpl, cm.data(), cm.size(), true, fmt.data(), fmt.size());
    }
    if (len < 0) return "This model's chat template is not supported";
    std::string prompt(fmt.data(), len);
    // Thinking models (Qwen3/3.5 style templates) would spend the whole token budget reasoning.
    // Pre-filling an empty think block is how their templates switch thinking off.
    if (s.no_think && tmpl && std::strstr(tmpl, "<think>") && prompt.find("<think>", prompt.size() > 64 ? prompt.size() - 64 : 0) == std::string::npos)
        prompt += "<think>\n\n</think>\n\n";

    int n = -llama_tokenize(vocab, prompt.c_str(), prompt.size(), nullptr, 0, true, true);
    std::vector<llama_token> toks(n);
    if (llama_tokenize(vocab, prompt.c_str(), prompt.size(), toks.data(), n, true, true) < 0) return "Tokenize failed";
    const int n_ctx = llama_n_ctx(ctx_);
    if ((int) toks.size() + 8 >= n_ctx) return "Conversation too long for the context size; start a new one or raise context in Settings";

    llama_memory_t mem = llama_get_memory(ctx_);
    llama_memory_clear(mem, true);

    llama_sampler * smpl = llama_sampler_chain_init(llama_sampler_chain_default_params());
    if (s.repeat_penalty > 1.0f || s.presence_penalty != 0.0f)
        llama_sampler_chain_add(smpl, llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), 256, std::max(1.0f, s.repeat_penalty), 0.0f, s.presence_penalty));
    if (s.dry_multiplier > 0.0f) {
        const char * breakers[] = {"\n", ":", "\"", "*", "—", "."};
        llama_sampler_chain_add(smpl, llama_sampler_init_dry(vocab, s.dry_multiplier, s.dry_base, s.dry_allowed_length, -1, breakers, 6));
    }
    if (s.top_n_sigma > 0.0f) llama_sampler_chain_add(smpl, llama_sampler_init_top_n_sigma(s.top_n_sigma));
    if (s.top_p < 1.0f) llama_sampler_chain_add(smpl, llama_sampler_init_top_p(s.top_p, 1));
    if (s.min_p > 0.0f) llama_sampler_chain_add(smpl, llama_sampler_init_min_p(s.min_p, 1));
    if (s.xtc_probability > 0.0f) llama_sampler_chain_add(smpl, llama_sampler_init_xtc(s.xtc_probability, s.xtc_threshold, 1, s.seed));
    llama_sampler_chain_add(smpl, llama_sampler_init_temp(s.temperature));
    llama_sampler_chain_add(smpl, llama_sampler_init_dist(s.seed));

    std::vector<std::string> banned;
    size_t max_ban = 0;
    for (auto & b : s.banned) { auto l = lower(b); if (!l.empty()) { banned.push_back(l); max_ban = std::max(max_ban, l.size()); } }

    llama_batch_ext * batch = llama_batch_ext_init(ctx_);
    std::string err;
    auto decode_one = [&](llama_token t, llama_pos p) {
        llama_batch_ext_clear(batch);
        int idx = llama_batch_ext_add_token(batch, 0, t);
        llama_batch_ext_set_pos(batch, idx, &p);
        llama_batch_ext_set_output_logits(batch, 0, true);
        return llama_process(ctx_, LLAMA_PROCESS_TYPE_DECODE, batch) == 0;
    };
    const int n_prompt = (int) toks.size();
    for (int i = 0; i < n_prompt && err.empty(); i += 512) {
        int cnt = std::min(512, n_prompt - i);
        llama_batch_ext_clear(batch);
        for (int j = 0; j < cnt; ++j) {
            int idx = llama_batch_ext_add_token(batch, 0, toks[i + j]);
            llama_pos p = i + j;
            llama_batch_ext_set_pos(batch, idx, &p);
        }
        llama_batch_ext_set_output_logits(batch, cnt - 1, true);
        if (llama_process(ctx_, LLAMA_PROCESS_TYPE_DECODE, batch) != 0) err = "Decode failed while reading the prompt";
    }

    std::vector<llama_token> gen;           // generated tokens
    std::vector<size_t> starts;             // byte offset of each token's text in `out`
    std::vector<std::vector<llama_token>> bans; // per generated position: tokens banned by backtracking
    std::string out, low;                   // generated text and its lower-cased copy
    size_t emitted = 0, scanned = 0;
    const size_t holdback = banned.empty() ? 0 : max_ban + 48;
    const int n_vocab = llama_vocab_n_tokens(vocab);
    std::vector<llama_token_data> cand(n_vocab);
    bool stop = false;

    auto emit = [&](size_t upto) {
        upto = std::min(upto, out.size());
        if (upto <= emitted) return;
        std::string chunk = out.substr(emitted, upto - emitted);
        size_t ok = muse_utf8_complete_prefix(chunk);
        if (ok == 0) return;
        if (!on_text(chunk.substr(0, ok))) stop = true;
        emitted += ok;
    };

    while (err.empty() && !stop && (int) gen.size() < s.max_tokens && n_prompt + (int) gen.size() + 1 < n_ctx) {
        const size_t i = gen.size();
        if (bans.size() <= i) bans.resize(i + 1);
        const float * logits = llama_get_logits_ith(ctx_, -1);
        for (int t = 0; t < n_vocab; ++t) cand[t] = {t, logits[t], 0.0f};
        for (auto b : bans[i]) cand[b].logit = -INFINITY;
        llama_token_data_array arr = {cand.data(), cand.size(), -1, false};
        llama_sampler_apply(smpl, &arr);
        llama_token t = arr.selected >= 0 ? arr.data[arr.selected].id : 0;
        llama_sampler_accept(smpl, t);
        if (llama_vocab_is_eog(vocab, t)) break;

        char buf[256];
        int k = llama_token_to_piece(vocab, t, buf, sizeof(buf), 0, false);
        gen.push_back(t);
        starts.push_back(out.size());
        if (k > 0) { out.append(buf, k); low += lower(std::string(buf, k)); }

        size_t hit = banned.empty() ? std::string::npos : muse_find_banned(low, banned, scanned);
        if (hit != std::string::npos && hit >= emitted && backtracks_ < 400) {
            // rewind to the token that starts the banned phrase and forbid it there
            size_t j = std::upper_bound(starts.begin(), starts.end(), hit) - starts.begin() - 1;
            ++backtracks_;
            if (bans[j].size() < 32) bans[j].push_back(gen[j]);
            out.resize(starts[j]); low.resize(starts[j]);
            gen.resize(j); starts.resize(j);
            bans.resize(j + 1);
            scanned = std::min(scanned, out.size());
            llama_pos keep = n_prompt + (llama_pos) j - 1;      // re-decode the token before position j
            llama_memory_seq_rm(mem, 0, keep, -1);
            llama_token prev = j == 0 ? toks.back() : gen[j - 1];
            llama_sampler_reset(smpl);
            for (auto g : gen) llama_sampler_accept(smpl, g);
            if (!decode_one(prev, keep)) err = "Decode failed while backtracking";
            continue;
        }
        scanned = out.size() > max_ban + 2 ? out.size() - max_ban - 2 : 0;
        if (out.size() > holdback) emit(out.size() - holdback);
        if (!decode_one(t, n_prompt + (llama_pos) i)) err = "Decode failed while generating";
    }
    if (!stop) emit(out.size());
    if (!stop && emitted < out.size()) on_text(out.substr(emitted));
    llama_batch_ext_free(batch);
    llama_sampler_free(smpl);
    return err;
}
