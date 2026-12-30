# Coloured Plexydra: rule, termination and growth

Dec 30, 2026 · @Perrin Alaine-Sedano

Giving every knot a colour lifts the Plexydra Game from the small Veblen ordinal (SVO) to ϑ(Ω^ω·ω), the ordinal popularly guessed for TREE. The game always ends, and the proofs are below. They are new and nobody else has reviewed them. Whether TREE itself sits at that ordinal is unproven, so this is not a proof that the game matches TREE.

## The rule

Colours are ranked: green is 0, blue is 1, red is 2, and so on without end. Every knot has a colour, leaves included. Below, 0 is a green leaf, B is a blue leaf, R is a red leaf, and blue(x y) is a blue knot with children x and y. Plain brackets are green.

One step with counter n:

1. **Green leaf:** it is removed. If it was the whole tree, the game is over.
2. **Green knot with one child:** the child replaces it.
3. **Coloured leaf:** it fades one colour and sprouts n + 1 green leaves. A blue leaf becomes (0 0 … 0).
4. **Coloured knot with one child x:** shrink x by one step inside the knot. Call the result X, or use X = x if x is bigger. The knot then fades one colour and gets n + 1 copies of X as its children.
5. **Knot with two or more children:** play the repaired Plexydra rule exactly as now. All the nested copies keep the knot’s own colour. A coloured leaf counts as nontrivial, and only a green leaf is trivial.

An all-green tree therefore plays exactly like the current repaired game.

## Comparing two trees

S is smaller than T if either of these holds:

- S is at most some child of T.
- Every child of S is smaller than T, and S loses on the first of these that differs: colour, then number of children, then the children compared from right to left.

This is Jervell’s order with colour checked first. A single blue leaf beats every green tree, however large, and a single red leaf beats every tree made of green and blue.

## The first few games

Let K(n) be the number of steps to kill one leaf of the highest colour when n colours are allowed, with the counter starting at 0.

| n | Start | What happens | K(n) |
| --- | --- | --- | --- |
| 1 | 0 | gone | 1 |
| 2 | B | (0), then 0, then gone | 3 |
| 3 | R | blue(0), then (B B), then ((((0 0 0) B) (0 0 0)) (0 0 0)), then an explosion | too large to compute |

TREE also starts 1, 3, enormous. That is a coincidence of small cases, not evidence that the functions match.

## It always ends (proven)

**Every step gives a smaller tree.** The proof is by induction on the tree T, one rule at a time:

- Rules 1 and 2 leave nothing, or a child of T.
- In rule 3 the new knot has a lower colour, and its green leaves are below T.
- In rule 4, x is a child of T, and the knot with x shrunk is below T by induction. So X is below T, and the new knot has a lower colour.
- In rule 5 every nested copy has children below T. It is either shorter than T or smaller at the active child.

**Nothing can shrink forever.** The order is a recursive path ordering, a standard tool for proving that programs stop. It is total, and if S fits inside T as a coloured tree then S ≤ T. Kruskal’s theorem for coloured trees says no infinite sequence can avoid an earlier tree fitting inside a later one, so no infinite descent exists. Finite colour ranks are enough here, because a step never adds a new colour.

Kruskal’s theorem is also what makes TREE finite. The game ends for the same reason TREE exists.

## Its strength is ϑ(Ω^ω·ω) (proven)

ϑ is the collapsing function in the version of Van der Meeren, Rathjen and Weiermann, where ϑ(0) = 1 and ϑ(Ω^ω) = SVO.

| Tree | Ordinal |
| --- | --- |
| Blue leaf | ϑ(Ω^ω) = SVO |
| Red leaf | ϑ(Ω^ω·2) |
| Leaf of colour m ≥ 1 | ϑ(Ω^ω·m) |
| Limit of all colours | ϑ(Ω^ω·ω) |

**The order is that long.** The trees below a leaf of colour m are exactly the trees using colours 0 to m − 1. Two order-preserving maps pin down their length:

- **Trees to ordinals.** A knot of colour c with children a₀ … aₚ goes to ϑ(Ω^ω·c + Ω^(p+1) + Ω^p·aₚ + … + a₀), with each child replaced by its own ordinal. A leaf goes to ϑ(Ω^ω·c). The rule for comparing ϑ values is the tree comparison above. So the length is at most ϑ(Ω^ω·m).
- **Ordinals to trees.** ϑ(Ω^ω·c + Ω^k·a\_k + … + a₀), with a\_k nonzero, goes to a knot of colour c with children 0, 0, a₀ … a\_k. A sum α + β goes to the green knot (α β). So the length is at least ϑ(Ω^ω·m).

**The game does not skip levels.** Let N(S) be the larger of S’s height and its widest knot. If S < T and n ≥ N(S), then S ≤ T\[n\], where T\[n\] is T after one step with counter n. This is by induction on T and then S:

- **Rules 3 and 4.** S has a lower colour, or is at most X. In the first case its children are below T\[n\] by induction. It has at most n children and T\[n\] has n + 1, so S < T\[n\].
- **Rule 5.** Write Aᵏ for the k-th nested copy. By induction on height, a tree of height k below T with N ≤ n is at most Aᵏ. Its children are at most Aᵏ⁻¹, which fills the left slots of Aᵏ. The remaining comparison is colour, length, or a child at or right of the active one, and the induction on T covers that. If only the first child differs, S is at most the starting copy A⁰.

So the rank reached by the game equals the ordinal of the tree. This is exactly the property the first version of Plexydra lacked.

## Its growth (proven, for the game’s own fundamental sequences)

Define the fast-growing hierarchy on trees: f of a green leaf is n + 1, f of (T) is f of T applied n times to n, and any other T uses T\[n\]. Let F(n) be f of the leaf of colour n, evaluated at n. This is f at ϑ(Ω^ω·ω), with ϑ(Ω^ω·n) as the n-th step up.

**Theorem.** F(n) ≤ K(n + 4) for every n, and K(n) ≤ F(n) for n ≥ 4.

**Passing through.** If the game is at T with counter c, S < T and N(S) ≤ c, the game later reaches S exactly. Computing f has the same property. Its state is a descending list of trees still to be applied, plus a number x. It reaches any lower list whose length is at most x and whose trees all have N at most x − 1.

**Sizes stay modest.** The height of T\[n\] is at most 1 + (height of T)(n + 2). Its width is at most the larger of T’s width and n + 1.

**Upper bound.** Let A₀, A₁, … be the positions of the game from the leaf of colour n − 1.

1. Computing F(n) starts at the list (leaf of colour n). For n ≥ 4 it passes through the list (A₀, 3), where 3 is the tree (((0))).
2. Applying f₃ makes the number far larger than the next list (A₁, 3) needs. So it passes through that too, and so on.
3. The number rises at least once per game step, so it ends at K(n) or more.

**Lower bound.** For a list s of trees t₁ ≥ t₂ ≥ …, build V(s) from a leaf by V ← (V tᵢ). Let Φ(s) = (V(s) (0)) and D(s) = ((Φ(s) 0) 0).

1. **Boost.** From D(s) with counter c ≥ 2, the game reaches Φ(s) with counter at least c·2^(c+1).
2. **Move on.** If s′ is the next list in the computation of f, then D(s′) < Φ(s). For c ≥ 5 the boosted counter covers N(D(s′)), so the game passes through D(s′).
3. **Start.** K(n + 4) begins at the leaf of colour n + 3 and passes the leaf of colour n + 2 with counter at least 2. Let X be the leaf of colour n + 1. The game then passes a knot of colour i with single child X, for i = n + 1 down to 0, and X itself. It reaches D(s) for the starting list s = (leaf of colour n) with counter at least n + 5, which is enough.

The game’s counter stays at or above the number in the computation of f, so K(n + 4) ≥ F(n).

## How this relates to TREE

- **Believed, not proven:** TREE grows at least like f at ϑ(Ω^ω·ω). The [Googology Wiki](https://googology.fandom.com/wiki/TREE_sequence) calls this strongly believed, but says the arguments given for it were wrong and that it has never been proved.
- **Why it is a natural guess:** the [conjecture of Van der Meeren, Rathjen and Weiermann](https://eprints.whiterose.ac.uk/81601/1/Well-partial-orderings%20and%20the%20big%20Veblen%20number.pdf) suggests ϑ(Ω^ω·n) for the natural length of the ordering on trees with n labels. That value is my reading of their formula. An ordinal length alone does not give a growth rate.
- **No claim about TREE(3):** nothing here says whether K(3) is larger or smaller.

The fair public claim is “reaches f at ϑ(Ω^ω·ω), the level TREE is believed to reach (proof awaiting review)”.

## Why colouring only the leaves falls short

A coloured leaf on otherwise green trees acts as one new constant and adds no new way of building. By the same kind of map, k extra leaf colours should reach only about ϑ(Ω^ω + k). That estimate has not been proven. The strength comes from coloured knots with children.

## Not proven

- The theorem uses the game’s own fundamental sequences. Other systems should give the same growth if they also skip nothing and grow modestly. No published system has been checked.
- The maths has not been reviewed by a googologist or logician.

## Computer checks

These test the lemmas on small trees. They do not test the theorem itself.

- **Green games:** steps for n = 0 to 3 on all 197 green trees with up to 7 knots, and order on all pairs with up to 6 knots, matched the repaired rule.
- **Order and shrinking:** three families were checked, namely up to 5 knots in 2 colours, 4 knots in 3 colours and 3 knots in 5 colours. The order was total and transitive, and all 6,490 steps gave a smaller tree.
- **No skipping:** it held for all 300,720 pairs S < T in those families.
- **Size bounds:** they held in all 7,788 steps tested.
- **Ordinals to trees:** the map kept the order of all 389,376 pairs from 624 sample ordinals below ϑ(Ω^ω·3).
- **Lists and boost:** 649,230 pairs of lists kept their order, and the boost bound held in all 942 runs.

## Sources

- [Googology Wiki, TREE sequence](https://googology.fandom.com/wiki/TREE_sequence), for what is known and believed about TREE
- [Van der Meeren, Rathjen and Weiermann, Well-partial-orderings and the big Veblen number](https://eprints.whiterose.ac.uk/81601/1/Well-partial-orderings%20and%20the%20big%20Veblen%20number.pdf), for ϑ and the conjecture
- [Wikipedia, Path ordering](<https://en.wikipedia.org/wiki/Path_ordering_(term_rewriting)>), for recursive path orderings
- [Plexydra Game: termination and growth](https://claude.ai/code/artifact/5de59b7b-2497-4374-882d-cad670810d9e), for the green game
