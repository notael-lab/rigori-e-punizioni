import numpy as np
def rot(ax,d):
    a=np.radians(d);c,s=np.cos(a),np.sin(a);o=np.zeros_like(a);i=np.ones_like(a)
    m={'X':[[i,o,o],[o,c,-s],[o,s,c]],'Y':[[c,o,s],[o,i,o],[-s,o,c]],'Z':[[c,-s,o],[s,c,o],[o,o,i]]}[ax]
    return np.moveaxis(np.array(m),2,0)
def load(p):
    L=open(p).read().split('\n');J=[];st=[];i=0;end=False
    while not L[i].startswith('MOTION'):
        w=L[i].split()
        if w:
            if w[0] in('ROOT','JOINT'): J.append(dict(n=w[1],p=st[-1] if st else -1,o=None,c=[]));st.append(len(J)-1)
            elif w[0]=='End': J.append(dict(n=J[st[-1]]['n']+'_end',p=st[-1],o=None,c=[]));st.append(len(J)-1)
            elif w[0]=='OFFSET': J[st[-1]]['o']=np.array(list(map(float,w[1:4])))
            elif w[0]=='CHANNELS': J[st[-1]]['c']=w[2:]
            elif w[0]=='}': st.pop()
        i+=1
    n=int(L[i+1].split()[1]);dt=float(L[i+2].split()[2])
    M=np.array([list(map(float,l.split())) for l in L[i+3:i+3+n]]);k=0;R=[];P=[]
    for j in J:
        r=np.repeat(np.eye(3)[None],n,0);t=np.repeat(j['o'][None],n,0).astype(float)
        for c in j['c']:
            v=M[:,k];k+=1
            if c.endswith('position'): t[:,'XYZ'.index(c[0])]=v+(0 if j['p']>=0 else 0)
            else: r=r@rot(c[0],v)
        if j['p']<0: R.append(r);P.append(t)
        else: R.append(R[j['p']]@r);P.append(P[j['p']]+np.einsum('nij,nj->ni',R[j['p']],t))
    return [j['n'] for j in J],np.stack(P,1)*0.056444,np.stack(R,1),dt
