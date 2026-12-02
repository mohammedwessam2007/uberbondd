// Host-side test of the Muse engine with a tiny real model.
#include "../app/src/main/cpp/engine.h"
#include <cassert>
#include <cstdio>
int main(int argc, char ** argv) {
    // UTF-8 boundary checks
    assert(muse_utf8_complete_prefix("abc") == 3);
    assert(muse_utf8_complete_prefix(std::string("a\xD8")) == 1);              // half of an Arabic letter
    assert(muse_utf8_complete_prefix(std::string("a\xD8\xA7")) == 3);          // full Arabic alef
    assert(muse_utf8_complete_prefix(std::string("\xF0\x9F\x98")) == 0);      // 3/4 of an emoji
    assert(muse_utf8_complete_prefix(std::string("\xF0\x9F\x98\x80")) == 4);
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
    // second load reuses engine
    err = e.load(argv[1], 1024, 2);
    if (!err.empty()) return 1;
    std::string bad = e.load("/nonexistent.gguf", 1024, 2);
    printf("bad load -> '%s'\n", bad.c_str());
    if (bad.empty() || e.loaded()) return 1;
    printf("ALL HOST TESTS PASSED\n");
}
