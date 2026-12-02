// Host-side test of the Muse engine with a tiny real model.
#include "../app/src/main/cpp/engine.h"
#include <algorithm>
#include <cassert>
#include <cstdio>
#include <cctype>
#include <sstream>
int main(int argc, char ** argv) {
    // UTF-8 boundary checks
    assert(muse_utf8_complete_prefix("abc") == 3);
    assert(muse_utf8_complete_prefix(std::string("a\xD8")) == 1);              // half of an Arabic letter
    assert(muse_utf8_complete_prefix(std::string("a\xD8\xA7")) == 3);          // full Arabic alef
    assert(muse_utf8_complete_prefix(std::string("\xF0\x9F\x98")) == 0);      // 3/4 of an emoji
    assert(muse_utf8_complete_prefix(std::string("\xF0\x9F\x98\x80")) == 4);
    // banned-phrase matcher: word boundaries, not-yet-terminated matches wait
    assert(muse_find_banned("an ar app", {"ar"}, 0) == 3);
    assert(muse_find_banned("an art app", {"ar"}, 0) == std::string::npos);
    assert(muse_find_banned("uses blockchain", {"blockchain"}, 0) == std::string::npos); // could still be "blockchains"
    assert(muse_find_banned("uses blockchain.", {"blockchain"}, 0) == 5);
    assert(muse_find_banned("a rich tapestry of", {"tapestry of"}, 0) == std::string::npos);
    assert(muse_find_banned("a rich tapestry of x", {"tapestry of"}, 0) == 7);
    MuseEngine e;
    std::string err = e.load(argv[1], 2048, 4);
    if (!err.empty()) { printf("LOAD FAIL %s\n", err.c_str()); return 1; }
    printf("model: %s\n", e.description().c_str());
    MuseSampling s; s.max_tokens = 120; s.xtc_probability = 0.5f; s.seed = 42;
    std::string out; int chunks = 0;
    err = e.generate({{"system", "You are a wildly creative inventor."}, {"user", "Give 3 strange startup ideas."}}, s,
                     [&](const std::string & t) { out += t; ++chunks; return true; });
    printf("---\n%s\n--- chunks=%d err='%s'\n", out.c_str(), chunks, err.c_str());
    if (!err.empty() || out.size() < 20) return 1;
    // cancellation
    std::string out2; int c2 = 0;
    err = e.generate({{"user", "Count to fifty."}}, s, [&](const std::string & t) { out2 += t; return ++c2 < 5; });
    printf("cancel test chunks=%d err='%s'\n", c2, err.c_str());
    if (c2 != 5 || !err.empty()) return 1;
    // anti-slop backtracking: ban words the model produced greedily and check they vanish
    MuseSampling g; g.temperature = 0.01f; g.min_p = 0.0f; g.presence_penalty = 0.0f; g.repeat_penalty = 1.0f; g.seed = 1; g.max_tokens = 80;
    std::vector<MuseMessage> q = {{"user", "Write two sentences about the ocean."}};
    std::string base; e.generate(q, g, [&](const std::string & t) { base += t; return true; });
    std::vector<std::string> ws; { std::istringstream is(base); std::string w;
        while (is >> w) { std::string c; for (char ch : w) if (std::isalpha((unsigned char) ch)) c += (char) std::tolower((unsigned char) ch);
            if (c.size() >= 5 && std::find(ws.begin(), ws.end(), c) == ws.end()) ws.push_back(c); } }
    if (ws.size() > 3) ws.resize(3);
    g.banned = ws;
    std::string ban_out; e.generate(q, g, [&](const std::string & t) { ban_out += t; return true; });
    std::string low = ban_out; for (auto & ch : low) ch = (char) std::tolower((unsigned char) ch);
    printf("base: %s\nbanned:", base.c_str()); for (auto & w : ws) printf(" %s", w.c_str());
    printf("\nafter: %s\nbacktracks=%d\n", ban_out.c_str(), e.last_backtracks());
    for (auto & w : ws) if (muse_find_banned(low + " ", {w}, 0) != std::string::npos) { printf("BANNED WORD LEAKED: %s\n", w.c_str()); return 1; }
    if (e.last_backtracks() == 0 || ban_out.size() < 20) return 1;
    // DRY + top-n-sigma smoke
    MuseSampling d = s; d.dry_multiplier = 0.8f; d.top_n_sigma = 1.5f;
    std::string dout; err = e.generate({{"user", "List ten fruits."}}, d, [&](const std::string & t) { dout += t; return true; });
    printf("dry/top-n-sigma: %zu bytes err='%s'\n", dout.size(), err.c_str());
    if (!err.empty() || dout.size() < 10) return 1;
    // second load reuses engine
    err = e.load(argv[1], 1024, 2);
    if (!err.empty()) return 1;
    std::string bad = e.load("/nonexistent.gguf", 1024, 2);
    printf("bad load -> '%s'\n", bad.c_str());
    if (bad.empty() || e.loaded()) return 1;
    printf("ALL HOST TESTS PASSED\n");
}
