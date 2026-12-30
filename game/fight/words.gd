class_name Words
## Exact state into text. Nothing here rounds: long numbers are cut off and marked with an ellipsis.
## Big counts arrive from Rust as strings of digits, so never turn one into an int before checking its length.

const SUP := "⁰¹²³⁴⁵⁶⁷⁸⁹"


static func sup(n: Variant) -> String:
	var out := ""
	for ch in str(n):
		out += SUP[int(ch)]
	return out


## A count as an int if it is at most `most`, otherwise most + 1. For deciding how many things to draw.
static func few(n: String, most: int) -> int:
	return mini(int(n), most + 1) if n.length() < 10 else most + 1


static func num(n: Variant) -> String:
	var s := str(n)
	if s.length() <= 15:
		var out := ""
		for i in s.length():
			out += ("," if i and (s.length() - i) % 3 == 0 else "") + s[i]
		return out
	if s[0] == "1" and s.count("0") == s.length() - 1:
		return "10" + sup(s.length() - 1)
	return "%s.%s… × 10%s" % [s[0], s.substr(1, 4), sup(s.length() - 1)]


static func count(n: Variant, one: String, many := "") -> String:
	return "%s %s" % [num(n), one if str(n) == "1" else many if many else one + "s"]


## A lower bound for a number too big for digits, such as 10^(...) or 3 ↑↑ (...).
static func tower(b: Variant) -> String:
	if b is String:
		return num(b)
	if b.arrows == 1:
		return "%d^(%s)" % [b.base, tower(b.times)]
	var arrows: String = "↑".repeat(b.arrows) if b.arrows < 5 else "↑" + sup(b.arrows)
	return "%d %s %s" % [b.base, arrows, tower(b.times) if b.times is String else "(%s)" % tower(b.times)]


static func ordinal(c: Array) -> String:
	var parts := PackedStringArray()
	for i in range(c.size() - 1, -1, -1):
		if c[i] == "0":
			continue
		var w := "ω" + (sup(i) if i > 1 else "")
		parts.append(num(c[i]) if i == 0 else w if c[i] == "1" else w + "·" + num(c[i]))
	return " + ".join(parts) if parts else "0"


# At most five parts, then how many more there are.
static func _list(all: Array) -> String:
	var parts := PackedStringArray(all.slice(0, 5))
	if all.size() > 5:
		parts.append("%d more groups" % (all.size() - 5))
	return ", ".join(parts)


static func about(s: Dictionary) -> String:
	match s.kind:
		"dead": return "Dead"
		"unknown": return "Still alive, but the fight was too long to know what is left of it"
		"tree": return ordinal(s.c) + ("" if s.c else " (a bare leaf, one hit left)")
		"stack": return count(s.n, "head")
		"dragon": return "n = %s. %s" % [num(s.n), _list(s.segs.map(func(g: Array) -> String: return _segments(g[0], g[1])))]
	var said := _list(s.cells.map(func(g: Array) -> String:
		if g[0] == g[1]:
			return "%s with %s" % [count(g[2], "cell"), count(g[0], "nucleus", "nuclei")]
		return "%s at each number of nuclei from %s to %s" % [count(g[2], "cell"), num(g[1]), num(g[0])]))
	if s.outer:
		said += ". %s still to come, with %s flagella" % [count(s.outer.size(), "layer"), ", then ".join(PackedStringArray(s.outer.map(num)))]
	return said


static func _segments(spikes: int, many: String) -> String:
	var what := "addition segment" if spikes < 0 else "multiplication segment" if spikes == 0 else "segment"
	return count(many, what) + (" with " + count(spikes, "spike") if spikes > 0 else "")


## What a hit did.
static func change(e: Dictionary) -> String:
	var c: Dictionary = e.change
	match c.type:
		"drop": return "You knock off a head."
		"pop":
			var said := "You pop a cell with no nuclei."
			if c.has("woke"):
				said += " That was the last one in its layer. The next layer wakes up: %s, and %s from the cells that died inside it." % [count(c.woke.arms, "flagellum", "flagella"), count(c.woke.nuclei, "nucleus", "nuclei")]
			return said
		"split": return "You slash a cell with %s. It splits into %s, each with one fewer." % [count(c.nuclei, "nucleus", "nuclei"), num(c.into)]
		"spikes": return "You slash a segment with %s. It becomes %s, and n goes back to 1." % [count(c.spikes, "spike"), _segments(c.spikes - 1, c.into)]
		"multiply": return "You slash a multiplication segment. It becomes %s, and n goes back to 0." % _segments(-1, c.into)
		"add": return "An addition segment drops off, and n goes up to %s." % num(c.n)
		"knot": return "The monster bites off one knot."
		"sprout": return "The monster breaks a fork, and in round %s your tree grows back %s in its place." % [num(e.round), ordinal(c.grew)]
		"last": return "The monster eats your last leaf."
	return ""


## state is FightSession.state(). resolved is the auto-resolve event, or {} if the fight was played out.
static func ending(state: Dictionary, winner: String, resolved: Dictionary) -> String:
	var won := winner == "player"
	var said := "You win! " if won else "You lose. "
	if resolved.get("at_least") == null:
		return said + "The monster took %s and you took %s." % [count(state.hits.monster, "hit"), num(state.hits.player)]
	var known: Variant = state.hits.monster if won else state.hits.player
	said += "%s took %s hits to kill" % ["The monster" if won else "Your tree", num(known) if known != null else "at least " + tower(resolved.at_least)]
	return said + (", too many to play out, so your damage was capped." if resolved.capped else ".")


## What came home from a won fight. home is what PlayerTree.finish() returned, left the tree straight after the fight.
static func spoils(home: Dictionary, left: Array) -> String:
	if not home:
		return ""
	var got := "You graft on a trophy of %s." % ordinal(home.added)
	if not home.added:
		got = "The trophy, %s, doesn't fit in your pot at all." % ordinal(home.trophy)
	elif home.cut:
		got = "The trophy is %s, but only %s fits in your pot." % [ordinal(home.trophy), ordinal(home.added)]
	return " You were left with %s. %s%s" % [ordinal(left), got, " Grafting it healed your tree completely." if home.healed else ""]
