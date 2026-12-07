## Atomic JSON saves: write temp file -> keep previous as backup -> rename temp into place.
extends RefCounted

const C = preload("res://scripts/core/config.gd")
const WorldState = preload("res://scripts/core/world_state.gd")


static func save(state, path: String = C.SAVE_PATH, backup: String = C.SAVE_BACKUP_PATH) -> bool:
	state.saved_unix = Time.get_unix_time_from_system()
	var text := JSON.stringify(state.to_dict(), "", false)
	var tmp := path + ".tmp"
	var f := FileAccess.open(tmp, FileAccess.WRITE)
	if f == null:
		push_error("Save failed to open %s: %s" % [tmp, FileAccess.get_open_error()])
		return false
	f.store_string(text)
	f.close()
	var dir := DirAccess.open(path.get_base_dir())
	if dir == null:
		return false
	if FileAccess.file_exists(path):
		if FileAccess.file_exists(backup):
			dir.remove(backup.get_file())
		dir.rename(path.get_file(), backup.get_file())
	var err := dir.rename(tmp.get_file(), path.get_file())
	if err != OK:
		push_error("Save rename failed: %s" % err)
		return false
	return true


static func has_save(path: String = C.SAVE_PATH) -> bool:
	return FileAccess.file_exists(path) or FileAccess.file_exists(C.SAVE_BACKUP_PATH)


## Returns a WorldState or null. Falls back to the backup if the main file is unreadable.
static func load_state(path: String = C.SAVE_PATH, backup: String = C.SAVE_BACKUP_PATH):
	for p in [path, backup]:
		if not FileAccess.file_exists(p):
			continue
		var text := FileAccess.get_file_as_string(p)
		var data = JSON.parse_string(text)
		if typeof(data) == TYPE_DICTIONARY and data.has("entities"):
			return WorldState.from_dict(data)
		push_warning("Save file %s is unreadable, trying backup." % p)
	return null


static func delete_saves() -> void:
	for p in [C.SAVE_PATH, C.SAVE_BACKUP_PATH]:
		if FileAccess.file_exists(p):
			DirAccess.remove_absolute(ProjectSettings.globalize_path(p))
