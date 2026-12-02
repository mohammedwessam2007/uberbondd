import numpy as np, sys, os, json, time
d=sys.argv[1]; N=int(sys.argv[2])
LUT=np.array([0,.5,1,1.5,2,3,4,6,-0.,-.5,-1,-1.5,-2,-3,-4,-6],np.float32)
def load(name,e,rows,cols):
    b=np.fromfile(f"{d}/{name}.{e:03d}",np.uint8).reshape(rows,cols//2)
    s=np.fromfile(f"{d}/{name}_scale.{e:03d}",np.uint8).reshape(rows,cols//32)
    v=np.empty((rows,cols),np.float32); v[:,0::2]=LUT[b&15]; v[:,1::2]=LUT[b>>4]
    return (v.reshape(rows,cols//32,32)*np.exp2(s.astype(np.float32)-127)[:,:,None]).reshape(rows,cols)
res={}
for name,rows,cols in [("up_proj",4096,8192),("down_proj",8192,4096)]:
    t=time.time()
    E=[load(name,e,rows,cols) for e in range(N)]
    s0=np.fromfile(f"{d}/{name}_scale.000",np.uint8)
    nrm=np.array([np.linalg.norm(x) for x in E]); M=sum(E)/N
    mean_frac=N*np.linalg.norm(M)**2/np.sum(nrm**2)
    F=np.stack([x.ravel()/np.linalg.norm(x) for x in E[:16]]); C=F@F.T; off=C[~np.eye(16,dtype=bool)]
    del F
    # per-expert own spectrum (raw and minus mean)
    def spec(A):
        sv=np.linalg.svd(A,compute_uv=False)**2; c=np.cumsum(sv)/sv.sum()
        return {k:round(float(c[k-1]),3) for k in (64,256,512,1024,2048)}
    own=[spec(E[i]) for i in range(2)]; dlt=[spec(E[i]-M) for i in range(2)]
    # shared subspace across experts
    small = cols if name=="up_proj" else rows   # input dim for up(8192), output dim for down(8192)
    G=np.zeros((8192,8192),np.float64)
    for x in E: G+= (x.T@x) if name=="up_proj" else (x@x.T)
    ev=np.sort(np.linalg.eigvalsh(G))[::-1]; c=np.cumsum(ev)/ev.sum()
    shared={k:round(float(c[k-1]),3) for k in (256,1024,2048,4096,6144)}
    res[name]=dict(scale_exp_range=[int(s0.min())-127,int(s0.max())-127], norms_cv=round(float(nrm.std()/nrm.mean()),3),
        mean_expert_energy_frac=round(float(mean_frac),4), pair_cos_mean=round(float(off.mean()),4), pair_cos_absmax=round(float(np.abs(off).max()),4),
        own_rank_energy=own, delta_from_mean_rank_energy=dlt, shared_8192dim_subspace_energy=shared, secs=round(time.time()-t))
    print(name, json.dumps(res[name]), flush=True)
    del E,G,M
json.dump(res,open(f"{d}/analysis.json","w"),indent=1)
