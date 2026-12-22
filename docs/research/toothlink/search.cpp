// Deterministic replay with libstdc++. Width samples include rejected trials.
#include <algorithm>
#include <climits>
#include <iostream>
#include <random>
#include <string>
#include <stdexcept>
#include <vector>
using namespace std;

struct Slot {
    string name;
    int w, h, x = 0, y = 0;
};

vector<Slot> inventory(int mode, bool revised) {
    if (revised) {
        // R shares the piezo level in the amplifier zone.
        return {{"USB",26,17}, {"Pack",29,10}, {"SW",mode%2 ? 11 : 14,mode%2 ? 8 : 10},
                {"AmpPz",21,18}, {"BTSp",mode<2 ? 26 : 25,20}};
    }
    vector<Slot> v = {{"USB",26,17},{"Pack",29,10},{"SW",14,10},{"R",8,3}};
    if (mode <= 2) v.push_back({"Sp",20,20});
    if (mode == 0 || mode == 2 || mode == 3) v.push_back({"Pz",12,12});
    if (mode == 0) v.push_back({"Amp",21,18});
    if (mode == 1) v.push_back({"AmpPz",21,18});
    if (mode == 2) v.push_back({"BTAmp",28,18});
    if (mode >= 3) v.push_back({"AmpSp",21,20});
    if (mode != 2) v.push_back({mode == 4 ? "BTPz" : "BT",23,16});
    return v;
}

bool accessible(const Slot& b, int width, int height) {
    bool side = b.x == 0 || b.x+b.w == width;
    bool end = b.y == 0 || b.y+b.h == height;
    if (b.name == "USB" || b.name.substr(0,2) == "BT") return b.w>b.h ? side : end;
    if (b.name == "SW") return b.w>b.h ? end : side;
    return true;
}

void search(mt19937& rng, int mode, int gap, int trials, bool revised) {
    auto parts = inventory(mode, revised);
    int best = INT_MAX, length = 0, height = 0;
    vector<Slot> winner;
    for (int t=0; t<trials; ++t) {
        shuffle(parts.begin(), parts.end(), rng);
        int w = 30+rng()%45, h = 0;
        vector<Slot> placed;
        for (auto b : parts) {
            int score = INT_MAX;
            Slot next{};
            bool xFirst = rng()%2;
            // Candidate origins lie on the border or beyond a placed edge.
            for (size_t i=0; i<=placed.size(); ++i) {
                b.x = i ? placed[i-1].x+placed[i-1].w+gap : 0;
                if (b.x+b.w>w) continue;
                for (size_t j=0; j<=placed.size(); ++j) {
                    b.y = j ? placed[j-1].y+placed[j-1].h+gap : 0;
                    auto clashes = [&](const Slot& d) {
                        return b.x<d.x+d.w+gap && d.x<b.x+b.w+gap &&
                               b.y<d.y+d.h+gap && d.y<b.y+b.h+gap;
                    };
                    if (any_of(placed.begin(),placed.end(),clashes)) continue;
                    int rank = xFirst ? b.x*100+b.y : b.y*100+b.x;
                    if (rank<score) { score=rank; next=b; }
                }
            }
            if (score==INT_MAX) break;
            placed.push_back(next);
            h=max(h,next.y+next.h);
        }
        int area = (w+4)*(h+4);
        // Preserve the original RNG stream on dominated complete trials.
        if (placed.size()==parts.size() && h<=w && area>=best) continue;
        if (placed.size()==parts.size() && h<=w && area<best &&
            all_of(placed.begin(),placed.end(),[&](const Slot& b){return accessible(b,w,h);})) {
            best=area; length=w+4; height=h+4; winner=placed;
        }
        for (auto& b : parts) if (rng()%2) swap(b.w,b.h);
    }
    if (winner.empty()) throw runtime_error("No feasible trial");
    cout<<mode<<" "<<gap<<" "<<best<<" "<<length<<"x"<<height;
    for (const auto& b : winner)
        cout<<" "<<b.name<<":"<<b.x+2<<","<<b.y+2<<","<<b.w<<","<<b.h;
    cout<<"\n";
}

int main() {
    for (int trials : {60000,300000,200000}) {
        mt19937 rng(13);
        bool revised = trials==200000;
        for (int mode=0; mode<(revised ? 4 : 5); ++mode)
            for (int gap=1; gap<=(revised ? 2 : 3); ++gap)
                search(rng,mode,gap,trials,revised);
    }
}
