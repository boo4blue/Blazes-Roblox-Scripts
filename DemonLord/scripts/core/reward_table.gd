## Possession-death reward: exactly one, mostly random, quality scaled by the adventurer's level.
## The pool itself is a PROTOTYPE (Config.REWARD_POOL); the designer has not defined the final pool.
extends RefCounted

const C = preload("res://scripts/core/config.gd")


static func tier_weights(level: int) -> Array:
	var out: Array = []
	for t in C.REWARD_TIERS:
		out.append(maxf(t.min, t.base + t.per_level * level))
	return out


static func roll(level: int, rng: RandomNumberGenerator) -> Dictionary:
	var weights := tier_weights(level)
	var total := 0.0
	for w in weights:
		total += w
	var pick := rng.randf() * total
	var idx := 0
	for i in weights.size():
		pick -= weights[i]
		if pick <= 0.0:
			idx = i
			break
	var tier_info: Dictionary = C.REWARD_TIERS[idx]
	var tier: int = tier_info.tier
	var options: Array = C.REWARD_POOL[tier]
	var entry: Dictionary = options[rng.randi_range(0, options.size() - 1)]
	var reward := {"tier": tier, "tier_name": tier_info.name, "kind": entry.kind}
	if entry.kind == "souls":
		var amount := rng.randi_range(entry.min, entry.max)
		reward["amount"] = int(round(amount * (1.0 + level * C.REWARD_SOULS_PER_LEVEL)))
		reward["name"] = "%d Souls" % reward.amount
	else:
		reward["name"] = entry.name
	return reward
