import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { woodTextures } from "./woodTextures";
import { legCenters, stoolGeometry } from "./geometry";
import { colors, parts, woodIds, type Design, type Wood } from "./product";

export function createScene(canvas: HTMLCanvasElement, onUnavailable: () => void) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(29, 1, 0.2, 160);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.rotateSpeed = 0.65;
  controls.maxPolarAngle = Math.PI * 0.48;
  const key = new T.DirectionalLight(0xfff8f2, 1.9);
  key.position.set(-9, -7, 16);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 45 });
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.018;
  const rim = new T.DirectionalLight(0xfff7ec, 0.67);
  rim.position.set(4, 8, 4);
  scene.add(key, rim, new T.HemisphereLight(0xfffcf9, 0xf0e6de, 1.45));
  const stool = new T.Group();
  scene.add(stool);
  const ground = new T.Mesh(
    new T.PlaneGeometry(90, 90),
    new T.ShadowMaterial({ color: 0x542b17, opacity: 0.028 }),
  );
  ground.receiveShadow = true;
  scene.add(ground);

  let frame = 0,
    disposed = false;
  const draw = () => {
    if (disposed || frame || maps.some((m) => !m.image)) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      renderer.render(scene, camera);
    });
  };
  controls.addEventListener("change", draw);
  const loader = new T.TextureLoader();
  const sources = new Map<string, T.Texture>();
  const maps = woodIds.map((wood) => {
    const { src, x, y, size } = woodTextures[wood];
    let source = sources.get(src);
    if (!source) {
      source = loader.load(
        src,
        () => {
          if (disposed) return;
          for (const m of maps) if (m.source === source?.source) m.needsUpdate = true;
          draw();
        },
        undefined,
        onUnavailable,
      );
      source.colorSpace = T.SRGBColorSpace;
      source.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      sources.set(src, source);
    }
    const texture = source.clone();
    texture.offset.set(x / 100, (100 - y - size) / 100);
    texture.repeat.set(size / 100, size / 100);
    return texture;
  });
  const map = (wood: Wood) => maps[woodIds.indexOf(wood)];
  const shade = document.createElement("canvas");
  shade.width = shade.height = 256;
  const ctx = shade.getContext("2d")!;
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, "#361c10");
  gradient.addColorStop(0.42, "#361c1066");
  gradient.addColorStop(1, "#361c1000");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  const shadow = new T.CanvasTexture(shade);
  const plane = new T.PlaneGeometry();
  function shadeFloor(x: number, y: number, width: number, height: number, opacity: number) {
    const mesh = new T.Mesh(
      plane,
      new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false, opacity }),
    );
    mesh.position.set(x, y, 0.005);
    mesh.scale.set(width, height, 1);
    stool.add(mesh);
  }

  const letters: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
  const wedges: T.Mesh[] = [];
  let seat: T.MeshStandardMaterial, legs: T.MeshStandardMaterial, wedgeWood: T.MeshStandardMaterial;
  let board: T.Mesh;
  const separate = { seat: 4.8, letters: 3.3, wedges: 2.1 };
  let design: Design;
  let distance = 35;
  const front = new T.Vector3(-0.36, -1, 0.75).normalize();
  function fit(direction?: T.Vector3) {
    if (!design) return;
    const dir = direction ?? camera.position.clone().sub(controls.target).normalize();
    const right = new T.Vector3().crossVectors(camera.up, dir).normalize();
    const up = new T.Vector3().crossVectors(dir, right);
    const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    // Fit the feet, the seat and the loose pieces without pulling the camera
    // back for unoccupied corners above the seat during assembly.
    const rise = board.position.z;
    const top = design.height + rise;
    const feet = parts.inset - parts.legRadius;
    const halfX = design.length / 2,
      halfY = design.depth / 2;
    const boxes = [
      [0, halfX - feet, halfY - feet],
      [top, halfX, halfY],
    ];
    if (rise) boxes.push([top + (rise * separate.wedges) / separate.seat, halfX - feet, halfY - feet]);
    const lift = (rise * separate.letters) / separate.seat;
    if (rise && letters.length)
      boxes.push([top + lift, Math.min(halfX - 2, letters.length * 1.5), 1.625]);
    controls.target.set(0, 0, top * 0.57 + lift * 0.36);
    distance = 0;
    for (const [z, x, y] of boxes) {
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          const v = new T.Vector3(i * x, j * y, z).sub(controls.target);
          const half = Math.max(
            Math.abs(v.dot(right)) / (camera.aspect * 0.821),
            Math.abs(v.dot(up)) / 0.746,
          );
          distance = Math.max(distance, v.dot(dir) + half / tan);
        }
    }
    camera.position.copy(dir).multiplyScalar(distance).add(controls.target);
    controls.update();
    draw();
  }
  const resize = () => {
    if (!canvas.clientHeight || !canvas.clientWidth) return;
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    fit();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function clear() {
    const geometries = new Set<T.BufferGeometry>();
    const materials = new Set<T.Material>();
    for (const child of stool.children) {
      if (child instanceof T.Mesh) {
        if (child.geometry !== plane) geometries.add(child.geometry);
        materials.add(child.material);
      }
    }
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    stool.clear();
    letters.length = 0;
    wedges.length = 0;
  }
  function part(g: T.BufferGeometry, material: T.MeshStandardMaterial) {
    const m = new T.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    stool.add(m);
    return m;
  }
  function woodMaterial() {
    return new T.MeshStandardMaterial({ vertexColors: true, map: map("sycamore") });
  }
  function update(next: Design) {
    const first = !design;
    const resized =
      first ||
      next.length !== design.length ||
      next.depth !== design.depth ||
      next.height !== design.height;
    if (resized || next.name !== design.name) {
      clear();
      const geo = stoolGeometry(next);
      seat = woodMaterial();
      legs = woodMaterial();
      wedgeWood = woodMaterial();
      board = part(geo.top, seat);
      for (const [x, y] of legCenters(next)) {
        part(geo.leg, legs).position.set(x, y, 0);
        const wedge = part(geo.wedge, wedgeWood);
        wedge.position.set(x, y, 0);
        wedges.push(wedge);
        shadeFloor(x, y, 2.95, 2.95, 0.62);
        shadeFloor(x + 0.6, y + 0.4, 5, 3, 0.21);
      }
      shadeFloor(0.3, 0.4, next.length * 1.5, next.depth * 1.55, 0.22);
      geo.inserts.forEach((g) => letters.push(part(g, woodMaterial())));
    }
    design = next;
    seat.map = map(next.top);
    legs.map = map(next.legs);
    wedgeWood.map = map(next.wedge);
    for (const m of [seat, legs, wedgeWood]) {
      // Keep the satin highlight broad so even pale maple retains visible grain.
      m.roughness = next.finish === "clear" ? 0.5 : 0.65;
      m.color.set(next.finish === "clear" ? "#ffffff" : next.finish === "honey" ? "#e8b47a" : "#faf9f9");
      if (m.map === map("maple")) m.color.multiplyScalar(0.83);
      if (m.map === map("oak")) m.color.multiplyScalar(1.09);
    }
    letters.forEach(({ material }, i) => {
      const color = next.letters[i];
      const previous = material.map;
      material.map = color === "wood" ? map("maple") : next.medium === "stain" ? map("sycamore") : null;
      if (!!previous !== !!material.map) material.needsUpdate = true;
      material.roughness = next.medium === "paint" ? 0.48 : 0.8;
      material.color.set(color === "wood" ? "#fff6e9" : colors[color].hex);
      if (color !== "wood" && next.medium === "stain")
        material.color.multiply(new T.Color(0.86, 1.48, 4.1));
    });
    if (resized) fit(first ? front : undefined);
    draw();
  }

  let animation = 0;
  function lift(raised: number[], apart: boolean) {
    cancelAnimationFrame(animation);
    const start = performance.now();
    const from = board.position.z,
      to = apart ? separate.seat : 0;
    const starts = letters.map((letter) => letter.position.z - from);
    const targets = letters.map((_, i) => (apart ? separate.letters : raised.includes(i) ? 2.05 : 0));
    if (from === to && starts.every((z, i) => z === targets[i])) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function tick(now: number) {
      // Lift the letters clear first. On the way back, seat the top before
      // the pieces settle. Offsets stay relative to the moving board.
      const elapsed = reduced ? Infinity : now - start;
      const seatProgress =
        from === to ? 1 : T.MathUtils.smoothstep(elapsed, apart ? 145 : 0, apart ? 740 : 595);
      const letterProgress =
        from === to
          ? T.MathUtils.smoothstep(elapsed, 0, 370)
          : T.MathUtils.smoothstep(elapsed, apart ? 0 : 295, apart ? 445 : 740);
      board.position.z = T.MathUtils.lerp(from, to, seatProgress);
      for (const wedge of wedges)
        wedge.position.z = board.position.z * (1 + separate.wedges / separate.seat);
      letters.forEach((letter, i) => {
        letter.position.z =
          board.position.z + T.MathUtils.lerp(starts[i] ?? 0, targets[i] ?? 0, letterProgress);
      });
      if (from !== to) fit();
      draw();
      if (seatProgress < 1 || letterProgress < 1) animation = requestAnimationFrame(tick);
    }
    tick(start);
  }

  return {
    update,
    lift,
    hitLetter(x: number, y: number) {
      const bounds = canvas.getBoundingClientRect();
      const ndc = new T.Vector2(
        ((x - bounds.left) * 2) / bounds.width - 1,
        1 - ((y - bounds.top) * 2) / bounds.height,
      );
      const ray = new T.Raycaster();
      ray.setFromCamera(ndc, camera);
      const [hit] = ray.intersectObjects(stool.children, false);
      return letters.findIndex((mesh) => mesh === hit?.object);
    },
    reset: () => fit(front),
    overhead: () => fit(new T.Vector3(0, -0.001, 1).normalize()),
    turn(angle: number) {
      camera.position.sub(controls.target).applyAxisAngle(camera.up, angle).add(controls.target);
      controls.update();
    },
    zoom(amount: number) {
      const v = camera.position.clone().sub(controls.target);
      v.setLength(T.MathUtils.clamp(v.length() * amount, distance * 0.48, distance * 1.5));
      camera.position.copy(v).add(controls.target);
      controls.update();
      draw();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(animation);
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      clear();
      ground.geometry.dispose();
      ground.material.dispose();
      plane.dispose();
      shadow.dispose();
      key.shadow.dispose();
      maps.forEach((t) => t.dispose());
      sources.forEach((t) => t.dispose());
      renderer.dispose();
    },
  };
}
