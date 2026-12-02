#include "engine.h"
#include "llama.h"
#include <algorithm>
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

std::string MuseEngine::generate(const std::vector<MuseMessage> & msgs, const MuseSampling & s,
                                 const std::function<bool(const std::string &)> & on_text) {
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

    int n = -llama_tokenize(vocab, prompt.c_str(), prompt.size(), nullptr, 0, true, true);
    std::vector<llama_token> toks(n);
    if (llama_tokenize(vocab, prompt.c_str(), prompt.size(), toks.data(), n, true, true) < 0) return "Tokenize failed";
    const int n_ctx = llama_n_ctx(ctx_);
    if ((int) toks.size() + 8 >= n_ctx) return "Conversation too long for the context size; start a new one or raise context in Settings";

    llama_memory_clear(llama_get_memory(ctx_), true);

    llama_sampler * smpl = llama_sampler_chain_init(llama_sampler_chain_default_params());
    if (s.repeat_penalty > 1.0f || s.presence_penalty != 0.0f)
        llama_sampler_chain_add(smpl, llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), 256, std::max(1.0f, s.repeat_penalty), 0.0f, s.presence_penalty));
    if (s.top_p < 1.0f) llama_sampler_chain_add(smpl, llama_sampler_init_top_p(s.top_p, 1));
    if (s.min_p > 0.0f) llama_sampler_chain_add(smpl, llama_sampler_init_min_p(s.min_p, 1));
    if (s.xtc_probability > 0.0f) llama_sampler_chain_add(smpl, llama_sampler_init_xtc(s.xtc_probability, s.xtc_threshold, 1, s.seed));
    llama_sampler_chain_add(smpl, llama_sampler_init_temp(s.temperature));
    llama_sampler_chain_add(smpl, llama_sampler_init_dist(s.seed));

    llama_batch_ext * batch = llama_batch_ext_init(ctx_);
    std::string err, pending;
    int pos = 0;
    // prompt in chunks
    for (size_t i = 0; i < toks.size() && err.empty(); i += 512) {
        int cnt = (int) std::min<size_t>(512, toks.size() - i);
        llama_batch_ext_clear(batch);
        for (int j = 0; j < cnt; ++j) {
            int idx = llama_batch_ext_add_token(batch, 0, toks[i + j]);
            llama_pos p = pos + j;
            llama_batch_ext_set_pos(batch, idx, &p);
        }
        llama_batch_ext_set_output_logits(batch, cnt - 1, true);
        if (llama_process(ctx_, LLAMA_PROCESS_TYPE_DECODE, batch) != 0) err = "Decode failed while reading the prompt";
        pos += cnt;
    }
    for (int produced = 0; err.empty() && produced < s.max_tokens; ++produced) {
        llama_token t = llama_sampler_sample(smpl, ctx_, -1);
        if (llama_vocab_is_eog(vocab, t)) break;
        char buf[256];
        int k = llama_token_to_piece(vocab, t, buf, sizeof(buf), 0, false);
        if (k > 0) pending.append(buf, k);
        size_t ok = muse_utf8_complete_prefix(pending);
        if (ok > 0) {
            if (!on_text(pending.substr(0, ok))) { pending.clear(); break; }
            pending.erase(0, ok);
        }
        if (pos + 1 >= n_ctx) break;
        llama_batch_ext_clear(batch);
        int idx = llama_batch_ext_add_token(batch, 0, t);
        llama_pos p = pos;
        llama_batch_ext_set_pos(batch, idx, &p);
        llama_batch_ext_set_output_logits(batch, 0, true);
        if (llama_process(ctx_, LLAMA_PROCESS_TYPE_DECODE, batch) != 0) err = "Decode failed while generating";
        ++pos;
    }
    if (!pending.empty()) on_text(pending);
    llama_batch_ext_free(batch);
    llama_sampler_free(smpl);
    return err;
}
