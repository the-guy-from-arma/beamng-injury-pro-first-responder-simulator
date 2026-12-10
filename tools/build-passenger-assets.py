"""Bake the two documented CC0 seated models into the BeamNG asset archive.

Run with Blender --background --python tools/build-passenger-assets.py --
SOURCE_DIRECTORY OUTPUT_ZIP. The source directory contains the two original
GLBs and their textures/ directory.
"""

import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import bpy
from mathutils import Vector


ROOT = "art/shapes/injurypro_passengers/"
MATERIAL = "injurypro_passenger_cloth"
COLOR = "422b4a26924743194596fa3df3609a45594da959344a5448ed498a4e14ad8206.png"
NORMAL = "2bf58eced3b3df3b099ac9307e5456f0ff1ca1e123d7bd7ee6db4b3900c7cf80.png"
MODELS = {
    "tee": ("woman_tee_sitting.glb", (0.0, -.145, .46), (.81, .73, .72)),
    "cap": ("veteran_cap_sitting.glb", (0.0, -.185, .56), (.88, .74, .72)),
}


def add(parent, tag, **attrs):
    return ET.SubElement(parent, tag, {k: str(v) for k, v in attrs.items()})


def coordinates(mesh, source_id, rows, fields):
    source = add(mesh, "source", id=source_id)
    array = add(source, "float_array", id=f"{source_id}-array", count=len(rows) * len(fields))
    array.text = " ".join(f"{value:.6f}" for row in rows for value in row)
    accessor = add(add(source, "technique_common"), "accessor", source=f"#{source_id}-array",
                   count=len(rows), stride=len(fields))
    for field in fields:
        add(accessor, "param", name=field, type="float")


def convert(source, origin, scale):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    obj = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    mesh = obj.data
    mesh.calc_loop_triangles()
    positions = []
    for vertex in mesh.vertices:
        point = obj.matrix_world @ vertex.co - Vector(origin)
        positions.append((point.x * scale[0], point.y * scale[1],
                          point.z * (scale[2] if point.z >= 0 else .62)))

    # The stock assets supply one shared material and texture atlas.
    root = ET.Element("COLLADA", xmlns="http://www.collada.org/2005/11/COLLADASchema", version="1.4.1")
    meta = add(root, "asset")
    add(meta, "unit", meter=1, name="meter")
    add(meta, "up_axis").text = "Z_UP"
    effect = add(add(root, "library_effects"), "effect", id=f"{MATERIAL}-effect")
    shading = add(add(add(effect, "profile_COMMON"), "technique", sid="common"), "lambert")
    add(add(shading, "diffuse"), "color").text = "1 1 1 1"
    material = add(add(root, "library_materials"), "material", id=MATERIAL, name=MATERIAL)
    add(material, "instance_effect", url=f"#{MATERIAL}-effect")
    geometry = add(add(root, "library_geometries"), "geometry", id="seated-human", name="seatedHuman")
    body = add(geometry, "mesh")
    coordinates(body, "positions", positions, "XYZ")
    normals = []
    for loop, corner in zip(mesh.loops, mesh.corner_normals):
        normal = corner.vector
        z_scale = scale[2] if positions[loop.vertex_index][2] >= 0 else .62
        normals.append(Vector((normal.x / scale[0], normal.y / scale[1], normal.z / z_scale)).normalized())
    coordinates(body, "normals", normals, "XYZ")
    coordinates(body, "uvs", [uv.vector for uv in mesh.uv_layers.active.uv], "ST")
    add(add(body, "vertices", id="vertices"), "input", semantic="POSITION", source="#positions")
    faces = add(body, "triangles", count=len(mesh.loop_triangles), material=MATERIAL)
    add(faces, "input", semantic="VERTEX", offset=0, source="#vertices")
    add(faces, "input", semantic="NORMAL", offset=1, source="#normals")
    add(faces, "input", semantic="TEXCOORD", offset=2, set=0, source="#uvs")
    add(faces, "p").text = " ".join(f"{mesh.loops[i].vertex_index} {i} {i}"
                                    for tri in mesh.loop_triangles for i in tri.loops)
    scene = add(add(root, "library_visual_scenes"), "visual_scene", id="Scene")
    node = add(scene, "node", id="seatedHuman", name="seatedHuman", type="NODE")
    instance = add(node, "instance_geometry", url="#seated-human")
    common = add(add(instance, "bind_material"), "technique_common")
    bound = add(common, "instance_material", symbol=MATERIAL, target=f"#{MATERIAL}")
    add(bound, "bind_vertex_input", semantic="UVMap", input_semantic="TEXCOORD", input_set=0)
    add(add(root, "scene"), "instance_visual_scene", url="#Scene")
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def build(source, output, notice):
    material = {MATERIAL: {"name": MATERIAL, "mapTo": MATERIAL, "class": "Material", "version": 1.5,
                            "Stages": [{"baseColorMap": ROOT + "people.png", "normalMap": ROOT + "people_normal.png",
                                        "roughnessFactor": .9, "metallicFactor": 0}],
                            "alphaTest": True, "alphaRef": 90, "doubleSided": True}}
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "w", compression=ZIP_DEFLATED, compresslevel=9) as package:
        for name, (file, origin, scale) in MODELS.items():
            package.writestr(ROOT + name + ".dae", convert(source / file, origin, scale))
        package.writestr(ROOT + "main.materials.json", json.dumps(material, indent=2))
        atlas = bpy.data.images.load(str(source / "textures" / COLOR), check_existing=True)
        atlas.scale(atlas.size[0] // 2, atlas.size[1] // 2)
        baked_color = output.with_name(output.stem + "-atlas.png")
        try:
            atlas.filepath_raw = str(baked_color)
            atlas.file_format = "PNG"
            atlas.save()
            package.write(baked_color, ROOT + "people.png")
        finally:
            baked_color.unlink(missing_ok=True)
        package.write(source / "textures" / NORMAL, ROOT + "people_normal.png")
        package.write(notice, ROOT + "LICENSES.txt")


if __name__ == "__main__":
    input_directory, output_zip = map(Path, sys.argv[sys.argv.index("--") + 1:])
    build(input_directory, output_zip, Path(__file__).resolve().with_name("passenger-assets-LICENSES.txt"))
