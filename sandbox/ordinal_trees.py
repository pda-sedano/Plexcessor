from __future__ import annotations

from functools import total_ordering


@total_ordering
class OrdTree:
    """
    Implements ordinal trees as defined in "Finite trees as ordinals" 
    by Herman Ruge Jervell, New Computational Paradigms (pp.211-220).
    """

    def __init__(self, children: list[OrdTree]):
        self.children = children

    def __eq__(self, value: object) -> bool:
        if len(self.children) != len(value.children):
            return False

        return all(
            my_child == your_child for my_child, your_child in zip(
                self.children,
                value.children,
                strict=True
            )
        )

    # A < B <--> A <= [B] V ([A] < B ^ [A] < [B]) where [X] is the immediate subtrees of X, 
    # ordered left to right.
    def __lt__(self, other):
        # A <= [B]
        if any(self < child or self == child for child in other.children):
            return True

        # [A] < B ^ [A] < [B]
        return all(child < other for child in self.children) and self.lt_lex(other)

    def lt_lex(self, other):
        """
        Returns True if this tree's child list is less than other's child list 
        under a reverse (right-to-left) lexicographic comparison. A longer child list
        is always bigger. If they're the same length, compare corresponding elements from
        right to left.
        """
        if len(self.children) == len(other.children):
            for my_child, your_child in zip(
                reversed(self.children),
                reversed(other.children),
                strict=True,
            ):
                if my_child == your_child:
                    continue

                return my_child < your_child

        return len(self.children) < len(other.children)

    def __str__(self) -> str:
        return f'({''.join([str(child) for child in self.children])})'


# The Plexydra Game
def plexydra(tree: OrdTree, limit=None):
    n = 0 # Number of steps
    history = [str(tree)]
    current = tree

    while (limit is None or n < limit) and current is not None:
        current = plexydra_step(current, n)
        n += 1
        history.append(str(current))

    return history, n


# A single step of the plexydra game
def plexydra_step(tree: OrdTree, n: int):
    # 0 or 1 children: easy case
    if len(tree.children) == 0:
        return None
    elif len(tree.children) == 1:
        return tree.children[0]

    current = tree

    # Find active child
    active_index = 0

    for i, child in enumerate(current.children):
        active_index = i

        if len(child.children) == 0:
            continue

        break

    active_child = current.children[active_index]

    # Perform reduction and replacement
    reduced_child = plexydra_step(active_child, n)
    replacement = [] if reduced_child is None else [reduced_child]
    current = OrdTree([active_child] * active_index + replacement + current.children[active_index + 1:])

    for i in range(n):
        current = OrdTree([current] * active_index + replacement + current.children[active_index + 1:])

    return current


# A single step of the repaired plexydra game.
#
# Same as plexydra_step, except when the FIRST child is nontrivial. The original
# rule makes no copies then, because there is nothing to the left of the first
# child. Here we shrink the first child, and then nest the resulting tree inside
# itself at the next active child along.
def plexydra_step_repaired(tree: OrdTree, n: int):
    # 0 or 1 children: easy case, same as before
    if len(tree.children) == 0:
        return None
    elif len(tree.children) == 1:
        return tree.children[0]

    first_child = tree.children[0]
    first_is_nontrivial = len(first_child.children) > 0

    # Find active child: the first nontrivial child AFTER the first child,
    # or the rightmost child if there isn't one
    active_index = len(tree.children) - 1

    for i in range(1, len(tree.children)):
        if len(tree.children[i].children) > 0:
            active_index = i
            break

    active_child = tree.children[active_index]

    # Reduce the active child. Everything from its position rightwards is the
    # same in every round of nesting.
    reduced_child = plexydra_step_repaired(active_child, n)
    replacement = [] if reduced_child is None else [reduced_child]
    right_side = replacement + tree.children[active_index + 1:]

    # Choose the starting tree, A^0
    if first_is_nontrivial:
        # NEW: shrink only the first child, and leave the rest of the tree alone
        current = OrdTree([plexydra_step_repaired(first_child, n)] + tree.children[1:])

        # If the first child was already bigger than that, start from it instead
        if first_child > current:
            current = first_child
    else:
        # Same as the original rule
        current = OrdTree([active_child] * active_index + right_side)

    # Nest n times: A^k has copies of A^(k-1) to the left of the reduced child
    for i in range(n):
        current = OrdTree([current] * active_index + right_side)

    return current


# Plays the game with the repaired step. Returns the same things as plexydra.
# Growth rate should be roughly f_SVO(n)!
def plexydra_repaired(tree: OrdTree, limit=None):
    n = 0 # Number of steps
    history = [str(tree)]
    current = tree

    while (limit is None or n < limit) and current is not None:
        current = plexydra_step_repaired(current, n)
        n += 1
        history.append(str(current))

    return history, n


# Convenience
def zero():
    return OrdTree([])


def succ(x):
    return OrdTree([x])


def branch(*args):
    return OrdTree(list(args))
