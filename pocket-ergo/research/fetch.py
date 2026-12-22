import json, subprocess, sys, os, concurrent.futures as cf
shard, out, nexp = sys.argv[1], sys.argv[2], int(sys.argv[3])
U=f"https://huggingface.co/Amazon-FMR/Ergo/resolve/main/{shard}"
os.makedirs(out, exist_ok=True)
hdr=os.path.join(out,"hdr.json")
subprocess.run(["curl","-sL","-r","8-1048583","-o",hdr,U],check=True)
h=json.loads(open(hdr,'rb').read().rstrip(b' \x00')); base=8+1048576
jobs=[]
for name in ["up_proj","up_proj_scale","down_proj","down_proj_scale"]:
    k=[x for x in h if x.endswith("feed_forward."+name)][0]
    a,b=h[k]["data_offsets"]; per=(b-a)//256
    for e in range(nexp):
        s=base+a+e*per
        jobs.append((f"{out}/{name}.{e:03d}", s, s+per-1))
def get(j):
    p,s,e=j
    if os.path.exists(p) and os.path.getsize(p)==e-s+1: return
    subprocess.run(["curl","-sL","--retry","4","-r",f"{s}-{e}","-o",p,U],check=True)
    assert os.path.getsize(p)==e-s+1, p
with cf.ThreadPoolExecutor(8) as ex: list(ex.map(get,jobs))
print("done",len(jobs))
