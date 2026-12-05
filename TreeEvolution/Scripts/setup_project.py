"""One-time editor setup for Tree Evolution.

Run inside the Unreal Editor (Python Script Plugin is enabled by the .uproject):
    Tools > Execute Python Script... > Scripts/setup_project.py
or from a shell:
    UnrealEditor-Cmd TreeEvolution.uproject -run=pythonscript -script="<abs path>/Scripts/setup_project.py"

Creates:
  /Game/TreeEvolution/Materials/M_TE_Surface   opaque, vertex colour, highlight + depletion params
  /Game/TreeEvolution/Materials/M_TE_Foliage   as Surface, two-sided, wind sway weighted by vertex alpha
  /Game/TreeEvolution/Materials/M_TE_Emissive  unlit glow (wisps, motes, glowcaps, moth wings)
  /Game/TreeEvolution/Materials/M_TE_Water     translucent water
  /Game/Maps/ForestClearing                    empty level; ATreeGameMode generates the forest at runtime

Existing assets are left alone; pass --force (in the -script= string) to rebuild the materials.
Parameter names must match TreeMaterialParams in Source/TreeEvolution/Mesh/TreeMaterialSubsystem.h.
"""
import sys

import unreal

MATERIAL_DIR = "/Game/TreeEvolution/Materials"
MAP_PATH = "/Game/Maps/ForestClearing"
FORCE = "--force" in " ".join(sys.argv)

# Tuning for the generated graphs (look-dev values, not gameplay balance).
HIGHLIGHT_GLOW = 2.5            # emissive multiplier applied to HighlightColor * HighlightAmount
DEPLETED_TINT = (0.42, 0.38, 0.3)  # colour multiplier when an object is fully drained
SURFACE_ROUGHNESS = 0.85
FOLIAGE_ROUGHNESS = 0.7
WIND_SPEED = 1.6                # radians per second
WIND_PHASE_SCALE = 0.004        # world X -> phase, so neighbouring plants do not sway in lockstep
WIND_AMPLITUDE = (3.0, 2.0, 0.0)  # cm at vertex alpha = 1
EMISSIVE_STRENGTH = 4.0
WATER_OPACITY = 0.72
WATER_ROUGHNESS = 0.05
WATER_SPECULAR = 0.8

MEL = unreal.MaterialEditingLibrary
ASSETS = unreal.EditorAssetLibrary


def expr(material, cls, x, y, **props):
    node = MEL.create_material_expression(material, cls, x, y)
    for key, value in props.items():
        node.set_editor_property(key, value)
    return node


def connect(src, src_out, dst, dst_in):
    if not MEL.connect_material_expressions(src, src_out, dst, dst_in):
        unreal.log_error(f"setup_project: failed to connect {src.get_name()}.{src_out} -> {dst.get_name()}.{dst_in}")


def to_property(src, src_out, prop):
    if not MEL.connect_material_property(src, src_out, prop):
        unreal.log_error(f"setup_project: failed to connect {src.get_name()}.{src_out} -> {prop}")


def new_material(name):
    path = f"{MATERIAL_DIR}/{name}"
    if ASSETS.does_asset_exist(path):
        if not FORCE:
            unreal.log(f"setup_project: {path} exists, skipping")
            return None
        ASSETS.delete_asset(path)
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    return tools.create_asset(name, MATERIAL_DIR, unreal.Material, unreal.MaterialFactoryNew())


def add_highlight_and_depletion(material):
    """Returns (base_colour_node, emissive_node) built from vertex colour + the shared parameters."""
    vc = expr(material, unreal.MaterialExpressionVertexColor, -900, 0)
    depletion = expr(material, unreal.MaterialExpressionScalarParameter, -900, 200,
                     parameter_name="Depletion", default_value=0.0)
    tint = expr(material, unreal.MaterialExpressionConstant3Vector, -900, 300,
                constant=unreal.LinearColor(*DEPLETED_TINT, 1.0))
    drained = expr(material, unreal.MaterialExpressionMultiply, -650, 150)
    connect(vc, "", drained, "A")
    connect(tint, "", drained, "B")
    base = expr(material, unreal.MaterialExpressionLinearInterpolate, -400, 0)
    connect(vc, "", base, "A")
    connect(drained, "", base, "B")
    connect(depletion, "", base, "Alpha")

    amount = expr(material, unreal.MaterialExpressionScalarParameter, -900, 450,
                  parameter_name="HighlightAmount", default_value=0.0)
    color = expr(material, unreal.MaterialExpressionVectorParameter, -900, 550,
                 parameter_name="HighlightColor", default_value=unreal.LinearColor(0.55, 1.0, 0.6, 1.0))
    glow = expr(material, unreal.MaterialExpressionConstant, -900, 700, r=HIGHLIGHT_GLOW)
    lit = expr(material, unreal.MaterialExpressionMultiply, -650, 500)
    connect(amount, "", lit, "A")
    connect(color, "", lit, "B")
    emissive = expr(material, unreal.MaterialExpressionMultiply, -400, 500)
    connect(lit, "", emissive, "A")
    connect(glow, "", emissive, "B")
    return vc, base, emissive


def finish(material):
    MEL.recompile_material(material)
    ASSETS.save_loaded_asset(material)
    unreal.log(f"setup_project: built {material.get_path_name()}")


def build_surface():
    m = new_material("M_TE_Surface")
    if not m:
        return
    _, base, emissive = add_highlight_and_depletion(m)
    rough = expr(m, unreal.MaterialExpressionConstant, -400, 300, r=SURFACE_ROUGHNESS)
    to_property(base, "", unreal.MaterialProperty.MP_BASE_COLOR)
    to_property(emissive, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    to_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    finish(m)


def build_foliage():
    m = new_material("M_TE_Foliage")
    if not m:
        return
    m.set_editor_property("two_sided", True)
    vc, base, emissive = add_highlight_and_depletion(m)
    rough = expr(m, unreal.MaterialExpressionConstant, -400, 300, r=FOLIAGE_ROUGHNESS)
    to_property(base, "", unreal.MaterialProperty.MP_BASE_COLOR)
    to_property(emissive, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    to_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)

    # WPO = sin(time * speed + worldX * phaseScale) * amplitude * vertexAlpha
    time = expr(m, unreal.MaterialExpressionTime, -1300, 900)
    speed = expr(m, unreal.MaterialExpressionConstant, -1300, 1000, r=WIND_SPEED)
    t = expr(m, unreal.MaterialExpressionMultiply, -1100, 900)
    connect(time, "", t, "A")
    connect(speed, "", t, "B")
    world = expr(m, unreal.MaterialExpressionWorldPosition, -1300, 1100)
    world_x = expr(m, unreal.MaterialExpressionComponentMask, -1100, 1100, r=True, g=False, b=False, a=False)
    connect(world, "", world_x, "")
    phase_scale = expr(m, unreal.MaterialExpressionConstant, -1100, 1200, r=WIND_PHASE_SCALE)
    phase = expr(m, unreal.MaterialExpressionMultiply, -900, 1100)
    connect(world_x, "", phase, "A")
    connect(phase_scale, "", phase, "B")
    angle = expr(m, unreal.MaterialExpressionAdd, -700, 950)
    connect(t, "", angle, "A")
    connect(phase, "", angle, "B")
    wave = expr(m, unreal.MaterialExpressionSine, -500, 950)
    connect(angle, "", wave, "")
    amplitude = expr(m, unreal.MaterialExpressionConstant3Vector, -500, 1050,
                     constant=unreal.LinearColor(*WIND_AMPLITUDE, 1.0))
    weighted = expr(m, unreal.MaterialExpressionMultiply, -300, 1050)
    connect(amplitude, "", weighted, "A")
    connect(vc, "A", weighted, "B")
    offset = expr(m, unreal.MaterialExpressionMultiply, -100, 950)
    connect(wave, "", offset, "A")
    connect(weighted, "", offset, "B")
    to_property(offset, "", unreal.MaterialProperty.MP_WORLD_POSITION_OFFSET)
    finish(m)


def build_emissive():
    m = new_material("M_TE_Emissive")
    if not m:
        return
    m.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    vc, _, highlight = add_highlight_and_depletion(m)
    strength = expr(m, unreal.MaterialExpressionConstant, -400, 800, r=EMISSIVE_STRENGTH)
    glow = expr(m, unreal.MaterialExpressionMultiply, -200, 700)
    connect(vc, "", glow, "A")
    connect(strength, "", glow, "B")
    total = expr(m, unreal.MaterialExpressionAdd, 0, 600)
    connect(glow, "", total, "A")
    connect(highlight, "", total, "B")
    to_property(total, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    finish(m)


def build_water():
    m = new_material("M_TE_Water")
    if not m:
        return
    m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
    _, base, emissive = add_highlight_and_depletion(m)
    opacity = expr(m, unreal.MaterialExpressionConstant, -400, 300, r=WATER_OPACITY)
    rough = expr(m, unreal.MaterialExpressionConstant, -400, 380, r=WATER_ROUGHNESS)
    spec = expr(m, unreal.MaterialExpressionConstant, -400, 460, r=WATER_SPECULAR)
    to_property(base, "", unreal.MaterialProperty.MP_BASE_COLOR)
    to_property(emissive, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    to_property(opacity, "", unreal.MaterialProperty.MP_OPACITY)
    to_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    to_property(spec, "", unreal.MaterialProperty.MP_SPECULAR)
    finish(m)


def build_map():
    if ASSETS.does_asset_exist(MAP_PATH):
        unreal.log(f"setup_project: {MAP_PATH} exists, skipping")
        return
    levels = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    if levels.new_level(MAP_PATH):
        levels.save_current_level()
        unreal.log(f"setup_project: created {MAP_PATH}")
    else:
        unreal.log_error(f"setup_project: could not create {MAP_PATH}")


def main():
    ASSETS.make_directory(MATERIAL_DIR)
    build_surface()
    build_foliage()
    build_emissive()
    build_water()
    build_map()


main()
