# python3 -I compare_coloured.py path/to/coloured.py [small|random|labels|games] : checks engine.js against the coloured rule in Python.
import sys, json, subprocess, os, random, importlib.util
sp = importlib.util.spec_from_file_location('co', sys.argv[1]); co = importlib.util.module_from_spec(sp); sp.loader.exec_module(co)
part = sys.argv[2] if len(sys.argv) > 2 else ''
C = 3; by = {}
def forests(k):
    if k == 0: yield (); return
    for i in range(1, k + 1):
        for f in by.get(i, []):
            for r in forests(k - i): yield (f,) + r
for n in range(1, 5): by[n] = [(c, f) for f in forests(n - 1) for c in range(C)]
rnd = random.Random(5)
def grow(n, c):
    if n == 1: return (rnd.randrange(c), ())
    n -= 1; k = []
    while n: m = rnd.randint(1, n); k.append(grow(m, c)); n -= m
    return (rnd.randrange(c), tuple(k))
A = [t for n in by for t in by[n]]; L = [0, 4, 5, 6, 9, 10, 11, 57, 1000, 1000000]
def relabel(t): return (L[t[0]], tuple(map(relabel, t[1])))
B = [grow(rnd.randint(5, 8), rnd.choice([2, 3, 5])) for _ in range(500)]
def show(t): c, k = t; return ('' if not c else 'gbrvw'[c] if c < 5 else str(c) + ':') + ('0' if not k else '(' + ' '.join(map(show, k)) + ')')
def run(q): return json.loads(subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'check-engine.js')], input=json.dumps(q), capture_output=True, text=True, check=True).stdout)
for key, name, ts, ns in (('small', 'all trees up to 4 knots, 3 colours', A, [0, 1, 2]), ('labels', 'random trees with labels up to a million', [relabel(grow(rnd.randint(1, 7), len(L))) for _ in range(500)], [0, 1]), ('random', 'random trees of 5 to 8 knots, up to 5 colours', B, [0, 1])):
    if part not in ('', key): continue
    js = run({'trees': [show(t) for t in ts], 'ns': ns, 'plain': 1})
    bad = sum((None if (r := co.step(t, k)) is None else show(r)) != js['steps'][i][j] for i, t in enumerate(ts) for j, k in enumerate(ns))
    b2 = sum((0 if a == b else -1 if co.less(a, b) else 1) != js['cmp'][i][j] for i, a in enumerate(ts) for j, b in enumerate(ts))
    print(name + ':', len(ts) * len(ns), 'steps,', bad, 'different;', len(ts) ** 2, 'comparisons,', b2, 'different')
# whole games, compared position by position while they stay small
if part not in ('', 'games'): sys.exit()
def size(t): return 1 + sum(map(size, t[1]))
n = bad = 0; q = []; want = []
for t in A[::3] + B[::5] + [relabel(t) for t in B[1::5]]:
    c = rnd.randint(0, 2); r = []; x = t
    for k in range(c, c + 9):
        x = co.step(x, k); r.append(None if x is None else show(x))
        if x is None or size(x) > 60: break
    q.append([show(t), c, len(r)]); want.append(r)
got = run({'games': q})
for a, b in zip(want, got): n += len(a); bad += sum(x != y for x, y in zip(a, b)) + (len(a) != len(b))
print(len(q), 'games,', n, 'positions,', bad, 'different')
