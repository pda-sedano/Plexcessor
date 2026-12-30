"""Coloured Plexydra. A tree is (colour, (child, child, ...)); colour 0 is green, 1 blue, 2 red, ...
With only colour 0 this is exactly the repaired Plexydra rule and Jervell's order."""
import sys
from functools import lru_cache
sys.setrecursionlimit(1000000)

def T(colour, *children): return (colour, tuple(children))
LEAF = T(0)

@lru_cache(None)
def less(s, t):
    """s < t: s is inside t, or t beats every child of s and wins on colour, then width, then children from the right."""
    if s == t: return False
    if any(s == x or less(s, x) for x in t[1]): return True
    if not all(less(x, t) for x in s[1]): return False
    if s[0] != t[0]: return s[0] < t[0]
    if len(s[1]) != len(t[1]): return len(s[1]) < len(t[1])
    for x, y in zip(reversed(s[1]), reversed(t[1])):
        if x != y: return less(x, y)

def bigger(s, t): return t if less(s, t) else s

@lru_cache(None)
def step(t, n):
    """One cut with counter n. None means the last green leaf has been cut."""
    c, kids = t
    if not kids:                                  # a bare leaf
        return None if c == 0 else (c - 1, (LEAF,) * (n + 1))
    first = kids[0]
    if len(kids) == 1 and c == 0: return first    # green stem: take the child
    cut = step(first, n)
    shrunk = (c, (() if cut is None else (cut,)) + kids[1:])
    if len(kids) == 1:                            # coloured stem: fade one colour, widen
        return (c - 1, (bigger(shrunk, first),) * (n + 1))
    # two or more children: Perrin's nesting, in colour c throughout
    a = next((i for i in range(1, len(kids)) if kids[i] != LEAF), len(kids) - 1)
    cut = step(kids[a], n)
    right = (() if cut is None else (cut,)) + kids[a+1:]
    cur = bigger(shrunk, first) if first != LEAF else (c, (kids[a],) * a + right)
    for _ in range(n): cur = (c, (cur,) * a + right)
    return cur

def play(t, n=0, limit=10**6):
    """Number of steps to kill t starting from counter n, or None if it passes the limit."""
    start = n
    while t is not None:
        if n - start >= limit: return None
        t = step(t, n); n += 1
    return n - start

def show(t):
    c, k = t
    return ("" if c == 0 else "gbrvwxyz"[c] if c < 8 else str(c)) + ("0" if not k else "(" + " ".join(map(show, k)) + ")")
