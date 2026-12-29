# python3 -I compare_with_python.py path/to/ordinal_trees.py : checks engine.js against the original Python on every small tree.
import sys, json, subprocess, os, importlib.util
sp = importlib.util.spec_from_file_location('ot', sys.argv[1]); ot = importlib.util.module_from_spec(sp); sp.loader.exec_module(ot)
by = {1: ['()']}
def forests(k):
    if k == 0: yield ''; return
    for i in range(1, k + 1):
        for f in by.get(i, []):
            for r in forests(k - i): yield f + r
for n in range(2, 8): by[n] = ['(' + f + ')' for f in forests(n - 1)]
def parse(s):
    st = [[]]
    for c in s:
        if c == '(': st.append([])
        else: k = st.pop(); st[-1].append(ot.OrdTree(k))
    return st[0][0]
S = [t for n in range(1, 8) for t in by[n]]; O = [parse(t) for t in S]; ns = [0, 1, 2, 3]; small = [i for i, t in enumerate(S) if len(t) <= 12]
js = json.loads(subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'check-engine.js')], input=json.dumps({'trees': S, 'ns': ns}), capture_output=True, text=True, check=True).stdout)
bad = n = 0
for i, t in enumerate(O):
    for j, k in enumerate(ns):
        if k == 3 and i not in small: continue
        r = ot.plexydra_step_repaired(t, k); n += 1; bad += (None if r is None else str(r)) != js['steps'][i][j]
print(n, 'steps compared,', bad, 'different')
m = b2 = 0
for i, a in enumerate(O):
    for j, b in enumerate(O): m += 1; b2 += (0 if a == b else -1 if a < b else 1) != js['cmp'][i][j]
print(m, 'comparisons,', b2, 'different')
