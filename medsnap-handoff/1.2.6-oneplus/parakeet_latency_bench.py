import json,sys,time,numpy as np,sherpa_onnx as so,soundfile as sf
p="/tmp/claude-0/s/857101221606/scratchpad/asrm/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8"
items=json.load(open("asrbench/wav/items.json"))
waves=[sf.read(it["wav"],dtype="float32") for it in items]; sr=waves[0][1]; ys=[w[0] for w in waves]
def rec(t): return so.OfflineRecognizer.from_transducer(encoder=f"{p}/encoder.int8.onnx",decoder=f"{p}/decoder.int8.onnx",joiner=f"{p}/joiner.int8.onnx",tokens=f"{p}/tokens.txt",model_type="nemo_transducer",num_threads=t)
def dec(r,y):
    s=r.create_stream(); t=time.perf_counter(); s.accept_waveform(sr,y); r.decode_stream(s); return time.perf_counter()-t
cat=np.concatenate(ys)
for th in (1,2,4):
    r=rec(th); dec(r,ys[0])
    d=np.array([len(y)/sr for y in ys]); l=np.array([min(dec(r,y) for _ in range(2)) for y in ys])
    b,a=np.polyfit(d,l,1)
    c11=min(dec(r,cat[:11*sr]) for _ in range(2)); c30=min(dec(r,cat[:30*sr]) for _ in range(2))
    print(f"threads {th}: utt len median {np.median(d):.2f}s (range {d.min():.1f}-{d.max():.1f}); latency median {np.median(l)*1000:.0f} ms; fit {a*1000:.0f} ms + {b*1000:.0f} ms/s audio; 11s clip {c11*1000:.0f} ms RTF {c11/11:.3f}; 30s clip {c30*1000:.0f} ms RTF {c30/30:.3f}")
