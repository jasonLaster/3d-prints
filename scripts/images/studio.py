"""Studio renders of exported model parts.

Run by scripts/images/blender.mjs:
  blender --background --factory-startup --python studio.py -- jobs.json

Every triangle comes from the app. This file only adds light, a floor and a
camera. One unit is one millimetre.
"""
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

WIDTH, HEIGHT = 1280, 960
FLOOR = "#e7e5e1"


def linear(value):
    channels = [int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels] + [1]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    preferences = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("METAL", "OPTIX", "CUDA", "HIP"):
        try:
            preferences.compute_device_type = kind
        except TypeError:
            continue
        preferences.get_devices()
        if any(device.type == kind for device in preferences.devices):
            for device in preferences.devices:
                device.use = device.type == kind
            scene.cycles.device = "GPU"
            break
    scene.cycles.samples = 64
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.05
    scene.cycles.max_bounces = 6
    # Keep the geometry on the device between shots of the same model.
    scene.render.use_persistent_data = True
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.93, 0.95, 1, 1)
    background.inputs["Strength"].default_value = 0.55
    return scene


def surface(name, color, **inputs):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = color
    for key, value in inputs.items():
        shader.inputs[key.replace("_", " ")].default_value = value
    return material


def wood(name, mesh, tones=("#a8743f", "#dcb683")):
    material = surface(name, linear("#c99a62"), Roughness=0.55)
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes["Principled BSDF"]
    coordinates = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    # Grain runs along the longest edge, whichever way the board points.
    faces = bmesh.new()
    faces.from_mesh(mesh)
    # Diagonals of a flat face do not count.
    edges = [edge for edge in faces.edges if edge.calc_face_angle(0) > math.radians(15)]
    longest = max(edges, key=lambda edge: edge.calc_length())
    grain = longest.verts[1].co - longest.verts[0].co
    faces.free()
    mapping.vector_type = "TEXTURE"
    mapping.inputs["Rotation"].default_value = grain.to_track_quat("X", "Z").to_euler()
    mapping.inputs["Scale"].default_value = (170, 9, 9)
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1
    noise.inputs["Detail"].default_value = 6
    noise.inputs["Distortion"].default_value = 0.4
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.3, linear(tones[0])
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.7, linear(tones[1])
    links.new(coordinates.outputs["Object"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
    return material


def finish(part, mesh, filament):
    kind = part["finish"]
    if kind == "wood":
        return wood(part["id"], mesh)
    if kind == "steel":
        return surface(part["id"], linear("#b9bdc2"), Metallic=1, Roughness=0.28)
    if kind == "brass":
        return surface(part["id"], linear("#d9ad5b"), Metallic=1, Roughness=0.28)
    if kind == "sand":
        return surface(part["id"], linear("#9c4a2f"), Roughness=0.95)
    if kind == "iron":
        return surface(part["id"], linear("#8f9397"), Metallic=0.85, Roughness=0.38)
    if kind == "aluminium":
        return surface(part["id"], linear("#c6c9cc"), Metallic=1, Roughness=0.4)
    if kind == "ply":
        return wood(part["id"], mesh, ("#cda877", "#e3c89d"))
    if kind == "bench":
        return wood(part["id"], mesh, ("#b98a58", "#d3aa78"))
    if kind == "black":
        return surface(part["id"], linear("#23262a"), Roughness=0.5)
    if kind == "clear":
        return surface(part["id"], linear("#dfe9ee"), Roughness=0.08, Transmission_Weight=0.9, IOR=1.3)
    color = filament.get(part["id"], filament.get("*", part["color"]))
    return surface(part["id"], linear(color), Roughness=0.42, IOR=1.46)


def load(directory, filament):
    with open(os.path.join(directory, "parts.json")) as file:
        parts = json.load(file)
    objects = []
    for part in parts:
        points = np.fromfile(os.path.join(directory, part["file"]), dtype="<f4").reshape(-1, 3)
        if not len(points):
            continue
        mesh = bpy.data.meshes.new(part["id"])
        mesh.from_pydata(points.tolist(), [], np.arange(len(points)).reshape(-1, 3).tolist())
        item = bpy.data.objects.new(part["id"], mesh)
        bpy.context.collection.objects.link(item)
        bpy.context.view_layer.objects.active = item
        bpy.ops.object.select_all(action="DESELECT")
        item.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=1e-4)
        bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.object.mode_set(mode="OBJECT")
        # Smooth across facets, sharp at real edges.
        bpy.ops.object.shade_auto_smooth(angle=math.radians(30))
        item.data.materials.append(finish(part, item.data, {} if part["kind"] == "set" else filament))
        item["set"] = part["kind"] == "set"
        objects.append((item, Vector(part["explode"])))
    return objects


def corners(objects):
    points = []
    for item, _ in objects:
        vertices = np.empty(len(item.data.vertices) * 3, dtype="f4")
        item.data.vertices.foreach_get("co", vertices)
        vertices = vertices.reshape(-1, 3)
        # The hull would do, but extremes along many directions are enough to frame by.
        directions = np.random.default_rng(1).normal(size=(200, 3))
        keep = np.unique((vertices @ directions.T).argmax(0))
        points.append(vertices[keep] + np.array(item.matrix_world.translation))
    return np.concatenate(points)


def frame(scene, points, azimuth, elevation, fill):
    """Point the camera from a direction and move back until everything fits."""
    data = bpy.data.cameras.new("Camera")
    data.lens, data.sensor_width = 70, 36
    data.clip_start, data.clip_end = 1, 1e6
    camera = bpy.data.objects.new("Camera", data)
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    a, e = math.radians(azimuth), math.radians(elevation)
    back = Vector((math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)))
    rotation = back.to_track_quat("Z", "Y").to_matrix()
    local = points @ np.array(rotation)
    tangent = np.array([18 / 70, 18 / 70 * HEIGHT / WIDTH]) * fill
    # Solve for the camera position that touches the frame on both sides.
    position = np.zeros(3)
    distances = []
    for axis in (0, 1):
        high = (local[:, axis] + local[:, 2] * tangent[axis]).max()
        low = (local[:, axis] - local[:, 2] * tangent[axis]).min()
        distances.append((high - low) / (2 * tangent[axis]))
        position[axis] = (high + low) / 2
    position[2] = max(distances)
    world = rotation @ Vector(position)
    camera.matrix_world = Matrix.Translation(world) @ rotation.to_4x4()
    return back


def light(name, target, offset, size, power, color):
    data = bpy.data.lights.new(name, "AREA")
    data.size, data.energy, data.color = size, power, color
    item = bpy.data.objects.new(name, data)
    item.location = target + offset
    item.rotation_euler = offset.to_track_quat("Z", "Y").to_euler()
    bpy.context.collection.objects.link(item)


def set_stage(scene, points, azimuth, floor, ground):
    low, high = points.min(0), points.max(0)
    size = float(np.linalg.norm(high - low))
    center = Vector(((low + high) / 2).tolist())
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=size * 200, location=(center.x, center.y, ground - size * 1e-4))
        bpy.context.object.data.materials.append(surface("Floor", linear(FLOOR), Roughness=0.9))
    a = math.radians(azimuth)
    front = Vector((math.sin(a), -math.cos(a), 0))
    right = Vector((math.cos(a), math.sin(a), 0))
    # Light follows the camera under the part when it looks up from below.
    up = Vector((0, 0, 1 if floor else -1))
    power = size * size * 0.000001 * 1e6
    light("Key", center, (-right * 1.1 + front * 0.5 + up * 1.5) * size, size * 0.9, power * 30, (1, 0.95, 0.88))
    light("Rim", center, (right * 1.2 - front * 1.0 + up * 0.9) * size, size * 0.8, power * 16, (0.88, 0.93, 1))
    return size


def set_sweep(scene, objects, points, azimuth, ground, front_light=False):
    """A dark room with a strip of light that moves across the front.

    Returns a function that puts the strip at 0 (off the left side) to 1 (off the right).
    Both ends are dark, so the last frame of a clip runs into the first.
    The window stands behind the part. `front_light` adds a light on the camera's side, for a
    part that blocks the window, such as a box with its lid open.
    """
    low, high = points.min(0), points.max(0)
    size = float(np.linalg.norm(high - low))
    center = Vector(((low + high) / 2).tolist())
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.2
    bpy.ops.mesh.primitive_plane_add(size=size * 200, location=(center.x, center.y, ground - size * 1e-4))
    bpy.context.object.data.materials.append(surface("Floor", linear("#6b665d"), Roughness=0.87))
    a = math.radians(azimuth)
    front = Vector((math.sin(a), -math.cos(a), 0))
    right = Vector((math.cos(a), math.sin(a), 0))
    up = Vector((0, 0, 1))
    power = size * size
    light("Window", center, (-right * 0.45 - front * 0.55 + up * 0.75) * size, size * 0.55, power * 11, (1, 0.94, 0.82))
    light("Fill", center, (right * 0.8 + front * 0.2 + up * 0.7) * size, size * 0.6, power * 2.4, (0.85, 0.94, 1))
    if front_light:
        scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35
        light("Front", center, (-right * 0.5 + front * 1.2 + up) * size, size, power * 22, (1, 0.95, 0.88))
    aim = front * 0.55 + up * 0.35
    light("Strip", center, aim * size, size * 0.08, power * 1.7, (1, 0.9, 0.72))
    strip = bpy.data.objects["Strip"]
    strip.data.shape, strip.data.size_y = "RECTANGLE", size * 0.5
    strip.data.spread = math.radians(50)
    # Its pool on the floor would draw the eye away from the part.
    lit = bpy.data.collections.new("Lit by the strip")
    for item, _ in objects:
        lit.objects.link(item)
    strip.light_linking.receiver_collection = lit

    def place(progress):
        strip.location = center + (aim + right * (progress - 0.5) * 1.55) * size

    return place


def there_and_back(progress):
    """0 at rest, 1 in the long middle, 0 again: a loop with soft starts and stops."""
    t = min(1, min(progress, 1 - progress) / 0.38)
    return t * t * t * (t * (6 * t - 15) + 10)


def set_clip(scene, objects, shot, size):
    """Lights and movement of a clip. Returns a function that poses it at 0 to 1.

    `turn` rotates the part by that many degrees, a full step of its symmetry. `rise`
    lifts the camera to that elevation and back. `spread` pulls the parts of an assembly
    apart and together again. Without any of them a strip of light crosses the part.
    """
    azimuth, elevation, fill = shot["azimuth"], shot["elevation"], shot.get("fill", 0.74)
    points = corners(objects)
    ground = points[:, 2].min()
    place_strip = set_sweep(scene, objects, points, azimuth, ground, shot.get("frontLight", False))
    kind = next((key for key in ("turn", "rise", "spread") if key in shot), "light")
    if kind == "light":
        frame(scene, points, azimuth, elevation, fill)
        return lambda progress: place_strip((progress + 0.5) % 1)
    # A light that stands still, a little to the left, models the part while it moves.
    place_strip(0.3)
    bpy.data.objects["Fill"].data.energy *= 2.5
    low, high = points.min(0), points.max(0)
    center = Vector(((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, 0))
    home = [item.matrix_world.copy() for item, _ in objects]

    def pose(progress):
        amount = there_and_back(progress)
        if kind == "turn":
            angle = Matrix.Rotation(math.radians(shot["turn"] * progress), 4, "Z")
            around = Matrix.Translation(center) @ angle @ Matrix.Translation(-center)
            for (item, _), start in zip(objects, home):
                item.matrix_world = around @ start
        if kind == "spread":
            for (item, direction), start in zip(objects, home):
                item.matrix_world = Matrix.Translation(direction * size * shot["spread"] * amount) @ start
        if kind != "turn" or not scene.camera:
            bpy.context.view_layer.update()
            if scene.camera:
                bpy.data.objects.remove(scene.camera)
            up = elevation + (shot["rise"] - elevation) * amount if kind == "rise" else elevation
            frame(scene, corners(objects) if kind == "spread" else points, azimuth, up, fill)

    return pose


def render_clip(scene, pose, clip, output):
    """`output`.png as the poster, and numbered frames in the directory `output`."""
    # The poster is the first frame, so that a card can start to move without a jump.
    pose(0)
    render(scene, f"{output}.png")
    scene.render.resolution_x, scene.render.resolution_y = clip["width"], clip["height"]
    scene.cycles.samples = 24
    scene.cycles.max_bounces = 3
    for index in clip.get("only") or range(clip["frames"]):
        pose(index / clip["frames"])
        render(scene, os.path.join(output, f"{index:03}.png"))


def render(scene, output):
    scene.render.filepath = output
    bpy.ops.render.render(write_still=True)


def clear_stage(objects):
    keep = {item for item, _ in objects}
    for item in list(bpy.data.objects):
        if item not in keep:
            bpy.data.objects.remove(item)


def main():
    with open(sys.argv[sys.argv.index("--") + 1]) as file:
        jobs = json.load(file)
    for job in jobs:
        started = time.time()
        scene = reset()
        objects = load(job["parts"], job["filament"])
        print(f"LOADED {job['id']} {time.time() - started:.1f}s", flush=True)
        # The camera and the light follow the model. Its surroundings may run out of frame.
        model = [(item, direction) for item, direction in objects if not item["set"]]
        points = corners(model)
        size = float(np.linalg.norm(points.max(0) - points.min(0)))
        for shot in job["shots"]:
            started = time.time()
            clear_stage(objects)
            for item, direction in objects:
                item.location = direction * size * shot.get("explode", 0)
            bpy.context.view_layer.update()
            # "focus" names the objects to frame instead, such as the whole saw table.
            focus = shot.get("focus")
            points = corners([pair for pair in objects if pair[0].name in focus] if focus else model)
            azimuth, elevation = shot["azimuth"], shot["elevation"]
            if "clip" in shot:
                pose = set_clip(scene, objects, shot, size)
                render_clip(scene, pose, shot["clip"], shot["output"])
                print(f"RENDERED {job['id']} {shot['name']} {time.time() - started:.1f}s", flush=True)
                continue
            set_stage(scene, points, azimuth, elevation > 0, corners(objects)[:, 2].min())
            frame(scene, points, azimuth, elevation, shot.get("fill", 0.74))
            render(scene, shot["output"])
            print(f"RENDERED {job['id']} {shot['name']} {time.time() - started:.1f}s", flush=True)


main()
