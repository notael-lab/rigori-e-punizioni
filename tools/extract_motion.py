"""Estrae le clip di js/motion-data.js dal database CMU (http://mocap.cs.cmu.edu), in versione BVH.

Uso: python3 tools/extract_motion.py <cartella data del repo una-dinosauria/cmu-mocap>
Ogni fotogramma: bacino xyz, quaternioni di bacino, petto e testa, poi per braccia (destra, sinistra)
omero, avambraccio, mano e per gambe (destra, sinistra) femore, tibia, piede: tutte direzioni unitarie.
"""
import base64, json, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from bvh import load

CLIPS = {  # nome: (file, istante zero, inizio, fine, fps)
    'kick': ('011/11_01', 3.37, -1.1, 1.55, 60),
    'jump': ('016/16_02', 2.0, -0.75, 1.3, 60),
    'idle': ('077/77_02', 0.0, 0.2, 7.0, 20),
}

def quat(m):
    q = np.zeros((len(m), 4))
    for i, r in enumerate(m):  # metodo di Shepperd tramite autovettore
        K = np.array([[r[0,0]-r[1,1]-r[2,2], 0, 0, 0], [r[0,1]+r[1,0], r[1,1]-r[0,0]-r[2,2], 0, 0],
                      [r[0,2]+r[2,0], r[1,2]+r[2,1], r[2,2]-r[0,0]-r[1,1], 0], [r[2,1]-r[1,2], r[0,2]-r[2,0], r[1,0]-r[0,1], r[0,0]+r[1,1]+r[2,2]]]) / 3
        w, v = np.linalg.eigh(K); q[i] = v[:, -1]
        if i and q[i] @ q[i-1] < 0: q[i] *= -1
    return q

out = {}
for name, (f, zero, a, b, fps) in CLIPS.items():
    n, P, Rm, dt = load(os.path.join(sys.argv[1], f + '.bvh'))
    t = np.arange(a, b, 1 / fps)
    I = np.clip(((zero + t) / dt).round().astype(int), 1, len(P) - 1)
    # media mobile leggera contro il rumore dei marcatori
    k = 2; P = np.mean([np.roll(P, s, 0) for s in range(-k, k + 1)], 0)
    p = lambda j: P[I, n.index(j)]
    u = lambda x: x / np.linalg.norm(x, axis=1, keepdims=True)
    cols = [p('Hips'), quat(Rm[I, n.index('Hips')]), quat(Rm[I, n.index('Spine1')]), quat(Rm[I, n.index('Head')])]
    for s in ('Right', 'Left'):
        cols += [u(p(s + 'ForeArm') - p(s + 'Arm')), u(p(s + 'Hand') - p(s + 'ForeArm')), u(p(s + 'HandIndex1') - p(s + 'Hand'))]
    for s in ('Right', 'Left'):
        cols += [u(p(s + 'Leg') - p(s + 'UpLeg')), u(p(s + 'Foot') - p(s + 'Leg')), Rm[I, n.index(s + 'Foot')][:, :, 2]]
    M = np.concatenate(cols, 1)
    leg = np.linalg.norm(p('RightLeg') - p('RightUpLeg'), axis=1).mean() + np.linalg.norm(p('RightFoot') - p('RightLeg'), axis=1).mean()
    M[:, :3] /= leg  # bacino in unità di lunghezza della gamba
    print(name, M.shape, 'gamba', leg.round(3), 'piede y', M[0, [44, 53]].round(2) if M.shape[1] > 53 else M[0, -1].round(2), 'testa', M[0, 11:15].round(2))
    out[name] = dict(fps=fps, start=a, frames=len(M), data=base64.b64encode((np.clip(M / 4, -1, 1) * 32767).astype('<i2').tobytes()).decode())
dst = os.path.join(os.path.dirname(__file__), '..', 'js', 'motion-data.js')
open(dst, 'w').write('// Generato da tools/extract_motion.py. Dati: mocap.cs.cmu.edu (finanziamento NSF EIA-0196217).\nexport default ' + json.dumps(out) + ';\n')
