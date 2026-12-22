#!/usr/bin/env python3
"""Pocket-Ergo budget: will Ergo fit and how fast would it run on this phone?

Reads Ergo's real Hugging Face config (ergo-config.json) and pocket.config.json,
then prints RAM, storage and tokens/sec predictions. Pure arithmetic; it does not
download or run the model. Predictions are estimates until measured.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
GB = 1e9


def load(path):
    with open(path) as f:
        return json.load(f)


def ergo_shapes(c):
    h = c["hidden_size"]
    L = c["num_hidden_layers"]
    dense = c.get("num_dense_blocks", 1)
    moe_layers = L - dense
    hd, nh, nkv = c["head_dim"], c["num_attention_heads"], c["num_key_value_heads"]
    # Two weight matrices per expert reproduces the published 1.1T / 55B totals.
    expert = 2 * h * c["moe_intermediate_size"]
    shared = 2 * h * c["shared_intermediate_size"]
    attn = h * nh * hd + 2 * h * nkv * hd + nh * hd * h
    dense_ffn = 2 * h * c["first_dense_intermediate_size"] * dense
    embed = c["vocab_size"] * h
    head = 0 if c.get("tie_word_embeddings") else c["vocab_size"] * h
    always_on = shared * moe_layers + attn * L + dense_ffn + head  # embedding stays on flash (row lookup)
    routed_total = expert * c["num_experts"] * moe_layers
    return {
        "h": h, "L": L, "moe_layers": moe_layers, "hd": hd, "nkv": nkv,
        "expert_slice": expert, "always_on": always_on, "embed": embed,
        "total": routed_total + always_on + embed,
        "active": expert * c["num_experts_per_tok"] * moe_layers + always_on + embed,
        "global_layers": L // c.get("global_attention_every_n_layers", 1),
        "local_window": c.get("local_attention_window", 0),
    }


def budget(ergo_cfg, pocket):
    s = ergo_shapes(ergo_cfg)
    dev, p = pocket["device"], pocket["pocket_ergo"]
    bw = dev.get("flash_read_gbps") or dev["flash_read_gbps_assumed"]
    measured = bool(dev.get("flash_read_gbps"))

    always_on_gb = s["always_on"] * p["always_on_bits"] / 8 / GB
    kv_per_tok = 2 * s["nkv"] * s["hd"] * p["kv_bits"] / 8
    local_layers = s["L"] - s["global_layers"]
    kv_gb = (s["global_layers"] * kv_per_tok * p["context_tokens"]
             + local_layers * kv_per_tok * min(s["local_window"], p["context_tokens"])) / GB
    ram_needed = always_on_gb + kv_gb + p["expert_cache_gb"] + dev["os_reserved_gb"]

    store_bits = p["hot_expert_fraction"] * p["hot_expert_bits"] + (1 - p["hot_expert_fraction"]) * p["cold_expert_bits"]
    routed_store_gb = s["expert_slice"] * p["keep_experts_per_layer"] * s["moe_layers"] * store_bits / 8 / GB
    storage_gb = routed_store_gb + always_on_gb + s["embed"] * 4 / 8 / GB

    read_bits = p["hot_usage_share"] * p["hot_expert_bits"] + (1 - p["hot_usage_share"]) * p["cold_expert_bits"]
    per_tok_gb = (s["expert_slice"] * p["experts_per_token"] * s["moe_layers"] * read_bits / 8
                  * (1 - p["cache_hit_rate"])) / GB
    io_s = per_tok_gb / (bw * p["thermal_derate"])
    active_now = s["expert_slice"] * p["experts_per_token"] * s["moe_layers"] + s["always_on"]
    compute_s = 2 * active_now / (dev["effective_gflops"] * 1e9)
    tok_s = 1 / (io_s + compute_s)
    return {
        "total_params_b": s["total"] / 1e9, "active_params_b": s["active"] / 1e9,
        "always_on_ram_gb": always_on_gb, "kv_cache_gb": kv_gb, "ram_needed_gb": ram_needed,
        "ram_ok": ram_needed <= dev["ram_gb"], "storage_gb": storage_gb,
        "storage_ok": None if dev.get("storage_free_gb") is None else storage_gb <= dev["storage_free_gb"],
        "flash_read_per_token_gb": per_tok_gb, "flash_gbps_used": bw, "flash_measured": measured,
        "tokens_per_s": tok_s,
        "minutes_per_answer": p["typical_thinking_tokens"] / tok_s / 60,
    }


def main(argv):
    pocket = load(argv[1] if len(argv) > 1 else os.path.join(HERE, "pocket.config.json"))
    ergo = load(os.path.join(HERE, "ergo-config.json"))
    b = budget(ergo, pocket)
    print(f"Ergo check: {b['total_params_b']:.0f}B total, {b['active_params_b']:.1f}B active (Amazon says 1100B / 55B)")
    print(f"RAM:     need {b['ram_needed_gb']:.1f} GB of {pocket['device']['ram_gb']} -> {'OK' if b['ram_ok'] else 'DOES NOT FIT'}"
          f"  (always-on {b['always_on_ram_gb']:.1f}, KV {b['kv_cache_gb']:.2f}, cache {pocket['pocket_ergo']['expert_cache_gb']}, OS {pocket['device']['os_reserved_gb']})")
    so = b["storage_ok"]
    print(f"Storage: {b['storage_gb']:.0f} GB on phone -> {'unknown (set storage_free_gb)' if so is None else ('OK' if so else 'NOT ENOUGH')}")
    src = "measured" if b["flash_measured"] else "ASSUMED - run bench_flash.py"
    print(f"Speed:   {b['flash_read_per_token_gb']:.2f} GB read/token at {b['flash_gbps_used']} GB/s ({src})"
          f" -> ~{b['tokens_per_s']:.2f} tokens/s")
    print(f"Answer:  ~{b['minutes_per_answer']:.0f} min for {pocket['pocket_ergo']['typical_thinking_tokens']} thinking tokens (Ergo always reasons)")
    print("These are estimates. Quality after pruning/low-bit is UNMEASURED.")
    return b


if __name__ == "__main__":
    main(sys.argv)
