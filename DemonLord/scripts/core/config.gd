## All tuning numbers live here. Change balance here, never inside logic.
## Use with: const C = preload("res://scripts/core/config.gd")
extends RefCounted

# --- Save
const SAVE_PATH := "user://save.json"
const SAVE_BACKUP_PATH := "user://save.bak.json"
const SAVE_VERSION := 1
const AUTOSAVE_SECONDS := 30.0

# --- Movement (metres / second)
const WALK_SPEED := 2.4
const RUN_SPEED := 5.6
const DEMON_LORD_SPEED_MULT := 1.15
const JUMP_VELOCITY := 5.2
const GRAVITY := 14.0
const TURN_SPEED := 12.0  # how fast a body turns to face its move direction
const RUN_STICK_THRESHOLD := 0.65  # joystick tilt above this runs

# --- Camera
const CAM_FP_HEIGHT := 1.68
const CAM_TP_DISTANCE := 4.6
const CAM_TP_HEIGHT := 1.55
const CAM_TOP_HEIGHT := 17.0
const CAM_TOP_BACK := 7.5
const CAM_LOOK_SENS_TOUCH := 0.0045
const CAM_LOOK_SENS_MOUSE := 0.0035
const CAM_PITCH_MIN := -1.3
const CAM_PITCH_MAX := 1.1

# --- Combat
const ATTACK_COOLDOWN := 0.75
const ATTACK_HIT_DELAY := 0.33  # seconds into the swing when damage lands
const ATTACK_RANGE := 2.0
const ATTACK_ARC_DOT := 0.25  # target must be roughly in front (dot product)
const DEMON_LORD_DAMAGE := 55
const ADVENTURER_BASE_DAMAGE := 12
const ADVENTURER_DAMAGE_PER_LEVEL := 3
const GOBLIN_DAMAGE := 9
const GOBLIN_HP := 45
const ADVENTURER_BASE_HP := 90
const ADVENTURER_HP_PER_LEVEL := 15
const XP_PER_GOBLIN := 35
const XP_PER_LEVEL := 100  # xp needed = level * this
const HP_REGEN_RESTING := 4.0  # hp / second while resting

# --- AI
const AI_AGGRO_RANGE := 9.0
const AI_GIVE_UP_RANGE := 18.0
const AI_ACTIVITY_MIN := 12.0
const AI_ACTIVITY_MAX := 35.0
const AI_HUNT_CHANCE := 0.25  # chance an adventurer picks "hunt goblins" as next activity
const AI_ARRIVE_DIST := 1.2
const GOBLIN_CAMP_SIZE := 4
const GOBLIN_RESPAWN_SECONDS := 45.0
const GOBLIN_LEASH := 14.0  # goblins return to camp beyond this distance

# --- Background (abstract) simulation, used when the region is not loaded
const BG_TICK := 1.0
const BG_HUNT_DAMAGE_PER_SEC := 3.0  # hp lost per second while hunting (scaled down by level)
const BG_HUNT_KILL_CHANCE_PER_SEC := 0.05
const OFFLINE_CATCHUP_CAP_SECONDS := 2.0 * 3600.0
const OFFLINE_STEP := 5.0

# --- Possession-death reward  (PROTOTYPE POOL — design is OPEN, see STATUS.md)
## Tier weight = base + per_level * level (never below min).
const REWARD_TIERS := [
	{"tier": 1, "name": "Common", "base": 60.0, "per_level": -4.0, "min": 5.0},
	{"tier": 2, "name": "Uncommon", "base": 30.0, "per_level": 0.0, "min": 5.0},
	{"tier": 3, "name": "Rare", "base": 8.0, "per_level": 2.5, "min": 1.0},
	{"tier": 4, "name": "Epic", "base": 1.5, "per_level": 1.2, "min": 0.5},
	{"tier": 5, "name": "Legendary", "base": 0.1, "per_level": 0.35, "min": 0.1},
]
const REWARD_POOL := {
	1: [{"kind": "souls", "min": 20, "max": 45}, {"kind": "item", "name": "Worn Dagger"}, {"kind": "item", "name": "Cracked Soul Shard"}],
	2: [{"kind": "souls", "min": 70, "max": 130}, {"kind": "item", "name": "Adventurer's Blade"}, {"kind": "item", "name": "Soul Shard"}],
	3: [{"kind": "souls", "min": 220, "max": 360}, {"kind": "item", "name": "Wraith Cloak"}, {"kind": "skill", "name": "Shadow Step"}],
	4: [{"kind": "souls", "min": 650, "max": 950}, {"kind": "item", "name": "Heart of the Fallen"}, {"kind": "title", "name": "Devourer of Heroes"}],
	5: [{"kind": "item", "name": "Echo of a Legend"}, {"kind": "skill", "name": "Mantle of the Lost"}],
}
const REWARD_SOULS_PER_LEVEL := 0.12  # souls rewards scale by (1 + level * this)

# --- Starting world
const START_SOULS := 100
const START_ADVENTURERS := [
	{"name": "Aria", "cls": "Swordswoman", "level": 2, "tunic": Color(0.16, 0.38, 0.22), "hair": Color(0.28, 0.15, 0.06)},
	{"name": "Bram", "cls": "Warrior", "level": 4, "tunic": Color(0.2, 0.25, 0.55), "hair": Color(0.08, 0.06, 0.05)},
	{"name": "Cedric", "cls": "Knight", "level": 7, "tunic": Color(0.55, 0.12, 0.1), "hair": Color(0.75, 0.6, 0.3)},
]

# --- Presentation
const DEATH_CAM_SECONDS := 2.8
const NOTIFY_SECONDS := 4.5
const INTERACT_RANGE := 2.6
const PORTAL_ARRIVE_DISTANCE := 6.5  # metres in front of a gate where travellers appear
