## The possession lifecycle (master plan §11). Pure rules on a WorldState; no nodes.
##  * possess  -> the player controls that exact entity; a permanent link is created.
##  * release  -> control returns to the Demon Lord; the link stays; the body lives on.
##  * death    -> the link ends forever and exactly one random reward is granted (once).
## Kept separate from gift returns, Demon-Lord-vs-Demon-Lord death and ordinary death.
extends RefCounted

const RewardTable = preload("res://scripts/core/reward_table.gd")
const WorldState = preload("res://scripts/core/world_state.gd")

const POSSESSABLE_KINDS := ["adventurer"]


static func can_possess(state, id: String) -> Dictionary:
	var e: Dictionary = state.get_entity(id)
	if e.is_empty():
		return {"ok": false, "reason": "No such being exists."}
	if state.ended.has(id) or not e.get("alive", false):
		return {"ok": false, "reason": "%s is dead. The link is severed forever." % e.name}
	if not POSSESSABLE_KINDS.has(e.kind):
		return {"ok": false, "reason": "That being cannot be possessed yet."}
	if state.controlled_id == id:
		return {"ok": false, "reason": "You already inhabit %s." % e.name}
	return {"ok": true, "reason": ""}


static func possess(state, id: String) -> Dictionary:
	var check := can_possess(state, id)
	if not check.ok:
		return check
	var e: Dictionary = state.get_entity(id)
	var first: bool = not state.links.has(id)
	if first:
		state.links.append(id)
	state.controlled_id = id
	state.log_event("possession", ("You possess %s for the first time." if first else "You return to %s.") % e.name, id)
	state.add_history(id, "Was possessed by the Demon Lord." if first else "The Demon Lord returned to this body.")
	return {"ok": true, "reason": "", "first": first}


static func release(state) -> Dictionary:
	var id: String = state.controlled_id
	if id == WorldState.DEMON_LORD_ID:
		return {"ok": false, "reason": "You are not possessing anyone."}
	var e: Dictionary = state.get_entity(id)
	state.controlled_id = WorldState.DEMON_LORD_ID
	state.log_event("possession", "You release %s. The link remains." % e.get("name", "?"), id)
	state.add_history(id, "The Demon Lord's presence left; life went on.")
	return {"ok": true, "reason": ""}


## Call for EVERY entity death. Returns the reward if this death severed a link, else {}.
static func on_death(state, id: String, cause: String, rng: RandomNumberGenerator) -> Dictionary:
	var e: Dictionary = state.get_entity(id)
	if e.is_empty() or not e.get("alive", false):
		return {}  # already dead: never process twice
	e.alive = false
	e.hp = 0
	e.activity = "dead"
	state.add_history(id, "Died: %s." % cause)
	state.log_event("death", "%s died (%s)." % [e.name, cause], id)
	if state.controlled_id == id:
		state.controlled_id = WorldState.DEMON_LORD_ID
	if not state.links.has(id) or state.rewards.has(id):
		return {}
	state.links.erase(id)
	state.ended.append(id)
	var reward := RewardTable.roll(int(e.get("level", 1)), rng)
	reward["source_id"] = id
	reward["source_name"] = e.name
	state.rewards[id] = reward
	grant(state, reward)
	state.log_event("reward", "The link to %s is severed. You claim: %s (%s)." % [e.name, reward.name, reward.tier_name], id)
	return reward


static func grant(state, reward: Dictionary) -> void:
	match reward.kind:
		"souls":
			state.souls += int(reward.amount)
		"skill":
			if not state.skills.has(reward.name):
				state.skills.append(reward.name)
		"title":
			if not state.titles.has(reward.name):
				state.titles.append(reward.name)
		_:
			state.inventory.append({"uid": state.new_id("item"), "name": reward.name, "kind": reward.kind,
				"tier": reward.tier, "source": reward.get("source_name", "")})
