const storageKey = "pispud-case-draft";
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const maxWall = (item) => Math.max(1, Math.min(12, item.depth - 0.5, Math.min(item.width, item.height) * 0.45));
const canvas = document.querySelector("#case-canvas");
const viewport = document.querySelector("#case-viewport");
const emptyState = document.querySelector("#case-empty");
const gl = canvas.getContext("webgl", { antialias: true, alpha: false, preserveDrawingBuffer: true });

function showToast(message) {
  const toast = document.querySelector("#tool-toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("visible"), 2200);
}

function setDirty() {
  const indicator = document.querySelector(".save-indicator");
  indicator.innerHTML = "<i></i> Unsaved changes";
  indicator.classList.add("unsaved");
}

function downloadDesign(data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "pispud-case-design.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let draft;
try {
  draft = JSON.parse(localStorage.getItem(storageKey) || "null");
} catch (error) {
  console.error("Could not read the saved case design.", error);
  draft = null;
}

const objects = Array.isArray(draft)
  ? draft
  : Array.isArray(draft?.objects)
    ? draft.objects
    : draft && Number.isFinite(draft.width)
      ? [{
          name: "Case body",
          shape: draft.type === "circle" ? "circle" : draft.type === "rectangle" ? "rectangle" : "rounded",
          x: 30,
          y: 30,
          width: Number(draft.width),
          height: Number(draft.height),
          depth: 16,
          color: draft.color || "#7cc6f5",
          borderColor: "#9bc8ff",
          border: 2,
          radius: 12,
        }]
      : [];

objects.splice(0, objects.length, ...objects.filter((item) => item && typeof item === "object"));
objects.forEach((item, index) => {
  item.id ||= `case-${index + 1}`;
  item.name ||= "Case shape";
  if (!["rounded", "rectangle", "circle", "custom", "triangle", "hexagon", "capsule", "star", "line"].includes(item.shape)) item.shape = "rounded";
  item.x = Number.isFinite(item.x) ? Math.max(0, item.x) : 30;
  item.y = Number.isFinite(item.y) ? Math.max(0, item.y) : 30;
  item.width = Number.isFinite(item.width) ? clamp(item.width, 1, 300) : 80;
  item.height = Number.isFinite(item.height) ? clamp(item.height, 1, 300) : 60;
  item.depth = Number.isFinite(item.depth) ? clamp(item.depth, 3, 60) : 16;
  item.rotationX = Number.isFinite(item.rotationX) ? clamp(item.rotationX, -360, 360) : 0;
  item.rotationY = Number.isFinite(item.rotationY) ? clamp(item.rotationY, -360, 360) : 0;
  item.rotationZ = Number.isFinite(item.rotationZ) ? clamp(item.rotationZ, -360, 360) : 0;
  delete item.scale;
  item.color = /^#[\da-f]{6}$/i.test(item.color || "") ? item.color : "#7cc6f5";
  item.borderColor = /^#[\da-f]{6}$/i.test(item.borderColor || "") ? item.borderColor : "#9bc8ff";
  item.border = Number.isFinite(item.border) ? clamp(item.border, 0, 12) : 2;
  item.radius = Number.isFinite(item.radius) ? clamp(item.radius, 0, 60) : 12;
  item.transparent = Boolean(item.transparent);
  item.hollow = Boolean(item.hollow);
  item.wall = Number.isFinite(item.wall) ? clamp(item.wall, 1, maxWall(item)) : Math.min(2, maxWall(item));
});

let selectedId = null;
let pointerAction = null;
let zoom = 1;
let rotationX = Number.isFinite(draft?.camera?.x) ? draft.camera.x : 24;
let rotationY = Number.isFinite(draft?.camera?.y) ? draft.camera.y : 32;
let activeView = "iso";
const unitsPerMm = 2.5;
const camera = {
  eye: [0, 0, 0],
  right: [1, 0, 0],
  up: [0, 1, 0],
  forward: [0, 0, -1],
  viewProjection: null,
};

function setStatus(message) {
  const indicator = document.querySelector(".save-indicator");
  indicator.innerHTML = `<i></i> ${message}`;
}

function failWebGl(error) {
  emptyState.innerHTML = "<strong>3D preview unavailable</strong><small>Enable WebGL in a supported browser and reload this page.</small>";
  console.error("Could not initialize the case designer's WebGL renderer.", error);
}

function createShader(type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Could not create a WebGL shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "Shader compilation failed.";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

const vertexSource = `
  attribute vec3 position;
  attribute vec3 normal;
  uniform mat4 viewProjection;
  varying vec3 surfaceNormal;
  void main() {
    gl_Position = viewProjection * vec4(position, 1.0);
    surfaceNormal = normal;
  }
`;
const fragmentSource = `
  precision mediump float;
  uniform vec3 surfaceColor;
  uniform float surfaceOpacity;
  varying vec3 surfaceNormal;
  void main() {
    float light = 0.34 + max(dot(normalize(surfaceNormal), normalize(vec3(-0.45, 0.72, 0.8))), 0.0) * 0.74;
    gl_FragColor = vec4(surfaceColor * light, surfaceOpacity);
  }
`;

let program;
let positionBuffer;
let normalBuffer;
let locations;
if (!gl) {
  failWebGl(new Error("WebGL is not supported."));
} else {
  try {
    program = gl.createProgram();
    if (!program) throw new Error("Could not create a WebGL program.");
    gl.attachShader(program, createShader(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, createShader(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "WebGL program linking failed.");
    }
    positionBuffer = gl.createBuffer();
    normalBuffer = gl.createBuffer();
    if (!positionBuffer || !normalBuffer) throw new Error("Could not create WebGL geometry buffers.");
    locations = {
      position: gl.getAttribLocation(program, "position"),
      normal: gl.getAttribLocation(program, "normal"),
      viewProjection: gl.getUniformLocation(program, "viewProjection"),
      color: gl.getUniformLocation(program, "surfaceColor"),
      opacity: gl.getUniformLocation(program, "surfaceOpacity"),
    };
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0.122, 0.145, 0.122, 1);
    gl.useProgram(program);
  } catch (error) {
    failWebGl(error);
    program = null;
  }
}

function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  const range = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (near + far) * range, -1,
    0, 0, near * far * 2 * range, 0,
  ]);
}

function lookAt(eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let length = Math.hypot(zx, zy, zz) || 1;
  zx /= length; zy /= length; zz /= length;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  length = Math.hypot(xx, xy, xz) || 1;
  xx /= length; xy /= length; xz /= length;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

function multiplyMatrices(a, b) {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      result[column * 4 + row] =
        a[row] * b[column * 4] +
        a[row + 4] * b[column * 4 + 1] +
        a[row + 8] * b[column * 4 + 2] +
        a[row + 12] * b[column * 4 + 3];
    }
  }
  return result;
}

function updateCamera() {
  if (!gl) return;
  const width = canvas.clientWidth / unitsPerMm;
  const height = canvas.clientHeight / unitsPerMm;
  const target = [width / 2, height / 2, 0];
  const azimuth = rotationY * Math.PI / 180;
  const elevation = rotationX * Math.PI / 180;
  const distance = Math.max(width, height) * 1.65 / zoom;
  camera.eye = [
    target[0] + Math.sin(azimuth) * Math.cos(elevation) * distance,
    target[1] + Math.sin(elevation) * distance,
    target[2] + Math.cos(azimuth) * Math.cos(elevation) * distance,
  ];
  camera.forward = [
    (target[0] - camera.eye[0]) / distance,
    (target[1] - camera.eye[1]) / distance,
    (target[2] - camera.eye[2]) / distance,
  ];
  camera.right = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
  camera.up = [
    -Math.sin(azimuth) * Math.sin(elevation),
    Math.cos(elevation),
    -Math.cos(azimuth) * Math.sin(elevation),
  ];
  const projection = perspective(Math.PI / 3.2, canvas.width / canvas.height, 0.1, distance * 5);
  camera.viewProjection = multiplyMatrices(projection, lookAt(camera.eye, target, camera.up));
}

function hexColor(hex) {
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

function rotateVector(item, x, y, z) {
  const rx = item.rotationX * Math.PI / 180;
  const ry = item.rotationY * Math.PI / 180;
  const rz = item.rotationZ * Math.PI / 180;
  const x1 = x;
  const y1 = y * Math.cos(rx) - z * Math.sin(rx);
  const z1 = y * Math.sin(rx) + z * Math.cos(rx);
  const x2 = x1 * Math.cos(ry) + z1 * Math.sin(ry);
  const y2 = y1;
  const z2 = -x1 * Math.sin(ry) + z1 * Math.cos(ry);
  return [
    x2 * Math.cos(rz) - y2 * Math.sin(rz),
    x2 * Math.sin(rz) + y2 * Math.cos(rz),
    z2,
  ];
}

function transformPoint(item, x, y, z) {
  const rotated = rotateVector(item, x - item.width / 2, item.height / 2 - y, z - item.depth / 2);
  const worldHeight = canvas.clientHeight / unitsPerMm;
  return [
    item.x + item.width / 2 + rotated[0],
    worldHeight - item.y - item.height / 2 + rotated[1],
    item.depth / 2 + rotated[2],
  ];
}

function polygonFor(item) {
  if (item.shape === "line") {
    return [[0, 0], [item.width, 0], [item.width, item.height], [0, item.height]];
  }
  if (item.shape === "circle") {
    return Array.from({ length: 48 }, (_, index) => {
      const angle = index * Math.PI * 2 / 48;
      return [
        item.width / 2 + Math.cos(angle) * item.width / 2,
        item.height / 2 + Math.sin(angle) * item.height / 2,
      ];
    });
  }
  if (["triangle", "hexagon", "star"].includes(item.shape)) {
    const sides = item.shape === "triangle" ? 3 : item.shape === "hexagon" ? 6 : 10;
    return Array.from({ length: sides }, (_, index) => {
      const angle = index * Math.PI * 2 / sides - Math.PI / 2;
      const radius = item.shape === "star" && index % 2 ? 0.22 : 0.48;
      return [
        item.width / 2 + Math.cos(angle) * item.width * radius,
        item.height / 2 + Math.sin(angle) * item.height * radius,
      ];
    });
  }
  if (item.shape === "capsule") {
    const points = [];
    if (item.width >= item.height) {
      const radius = item.height / 2;
      for (let index = 0; index <= 12; index += 1) {
        const angle = -Math.PI / 2 + Math.PI * index / 12;
        points.push([item.width - radius + Math.cos(angle) * radius, radius + Math.sin(angle) * radius]);
      }
      for (let index = 0; index <= 12; index += 1) {
        const angle = Math.PI / 2 + Math.PI * index / 12;
        points.push([radius + Math.cos(angle) * radius, radius + Math.sin(angle) * radius]);
      }
    } else {
      const radius = item.width / 2;
      for (let index = 0; index <= 12; index += 1) {
        const angle = Math.PI * index / 12;
        points.push([radius + Math.cos(angle) * radius, item.height - radius + Math.sin(angle) * radius]);
      }
      for (let index = 0; index <= 12; index += 1) {
        const angle = Math.PI + Math.PI * index / 12;
        points.push([radius + Math.cos(angle) * radius, radius + Math.sin(angle) * radius]);
      }
    }
    return points;
  }
  if (item.shape === "custom") {
    return [
      [item.width * .06, item.height * .32], [item.width * .3, item.height * .08],
      [item.width * .76, 0], [item.width * .96, item.height * .23],
      [item.width * .87, item.height * .86], [item.width * .54, item.height],
      [item.width * .1, item.height * .8],
    ];
  }
  if (item.shape === "rounded" && item.radius > 0) {
    const radius = Math.min(item.radius, item.width / 2, item.height / 2);
    const corners = [
      [item.width - radius, radius, -Math.PI / 2, 0],
      [item.width - radius, item.height - radius, 0, Math.PI / 2],
      [radius, item.height - radius, Math.PI / 2, Math.PI],
      [radius, radius, Math.PI, Math.PI * 1.5],
    ];
    return corners.flatMap(([cx, cy, start, end]) =>
      Array.from({ length: 8 }, (_, index) => {
        const angle = start + (end - start) * index / 7;
        return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
      }),
    );
  }
  return [[0, 0], [item.width, 0], [item.width, item.height], [0, item.height]];
}

function triangle(positions, normals, a, b, c, normal) {
  positions.push(...a, ...b, ...c);
  normals.push(...normal, ...normal, ...normal);
}

function makeMesh(item) {
  const positions = [];
  const normals = [];
  const outline = polygonFor(item);
  const center = [item.width / 2, item.height / 2];
  const point = ([x, y], z) => transformPoint(item, x, y, z);
  const face = (a, b, c, normal) => triangle(positions, normals, a, b, c, rotateVector(item, ...normal));
  const hollow = item.hollow;
  const wall = hollow
    ? Math.min(Math.max(0.5, item.wall), item.depth - 0.5, Math.min(item.width, item.height) * 0.45)
    : 0;
  const innerOutline = hollow
    ? outline.map(([x, y]) => [
        center[0] + (x - center[0]) * Math.max(0.1, (item.width - wall * 2) / item.width),
        center[1] + (y - center[1]) * Math.max(0.1, (item.height - wall * 2) / item.height),
      ])
    : null;
  for (let index = 0; index < outline.length; index += 1) {
    const a = outline[index];
    const b = outline[(index + 1) % outline.length];
    face(point(center, 0), point(a, 0), point(b, 0), [0, 0, -1]);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    const sideNormal = [dy / length, dx / length, 0];
    const frontA = point(a, item.depth);
    const frontB = point(b, item.depth);
    const backA = point(a, 0);
    const backB = point(b, 0);
    face(frontA, frontB, backB, sideNormal);
    face(frontA, backB, backA, sideNormal);
    if (!hollow) {
      face(point(center, item.depth), frontB, frontA, [0, 0, 1]);
      continue;
    }

    const innerA = innerOutline[index];
    const innerB = innerOutline[(index + 1) % innerOutline.length];
    face(frontA, frontB, point(innerB, item.depth), [0, 0, 1]);
    face(frontA, point(innerB, item.depth), point(innerA, item.depth), [0, 0, 1]);

    const innerTopA = point(innerA, item.depth);
    const innerTopB = point(innerB, item.depth);
    const innerFloorA = point(innerA, wall);
    const innerFloorB = point(innerB, wall);
    const innerNormal = sideNormal.map((value) => -value);
    face(innerTopA, innerFloorB, innerTopB, innerNormal);
    face(innerTopA, innerFloorA, innerFloorB, innerNormal);
    face(point(center, wall), innerFloorA, innerFloorB, [0, 0, 1]);
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals) };
}

function makeBorderMesh(item) {
  const positions = [];
  const normals = [];
  const outline = polygonFor(item);
  const center = [item.width / 2, item.height / 2];
  const widthScale = Math.max(0, (item.width - item.border * 2) / item.width);
  const heightScale = Math.max(0, (item.height - item.border * 2) / item.height);
  const point = ([x, y]) => transformPoint(item, x, y, item.depth + 0.04);
  const face = (a, b, c) => triangle(positions, normals, a, b, c, rotateVector(item, 0, 0, 1));
  const inset = ([x, y]) => [
    center[0] + (x - center[0]) * widthScale,
    center[1] + (y - center[1]) * heightScale,
  ];
  for (let index = 0; index < outline.length; index += 1) {
    const a = outline[index];
    const b = outline[(index + 1) % outline.length];
    const innerA = inset(a);
    const innerB = inset(b);
    face(point(a), point(b), point(innerB));
    face(point(a), point(innerB), point(innerA));
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals) };
}

function bindMesh(mesh, color, opacity = 1) {
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(locations.position);
  gl.vertexAttribPointer(locations.position, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(locations.normal);
  gl.vertexAttribPointer(locations.normal, 3, gl.FLOAT, false, 0, 0);
  gl.uniformMatrix4fv(locations.viewProjection, false, camera.viewProjection);
  gl.uniform3fv(locations.color, color);
  gl.uniform1f(locations.opacity, opacity);
}

function drawGrid() {
  const width = canvas.clientWidth / unitsPerMm;
  const height = canvas.clientHeight / unitsPerMm;
  const positions = [];
  for (let x = 0; x <= width; x += 20) positions.push(x, 0, -0.5, x, height, -0.5);
  for (let y = 0; y <= height; y += 20) positions.push(0, y, -0.5, width, y, -0.5);
  const normals = new Float32Array(positions.length);
  for (let index = 2; index < normals.length; index += 3) normals[index] = 1;
  bindMesh({ positions: new Float32Array(positions), normals }, [0.20, 0.24, 0.20]);
  gl.drawArrays(gl.LINES, 0, positions.length / 3);
}

function drawSelection(item) {
  const vertices = [
    transformPoint(item, 0, 0, item.depth + 0.2),
    transformPoint(item, item.width, 0, item.depth + 0.2),
    transformPoint(item, item.width, item.height, item.depth + 0.2),
    transformPoint(item, 0, item.height, item.depth + 0.2),
    transformPoint(item, 0, 0, 0),
    transformPoint(item, item.width, 0, 0),
    transformPoint(item, item.width, item.height, 0),
    transformPoint(item, 0, item.height, 0),
  ];
  const edges = [
    0,1,1,2,2,3,3,0,4,5,5,6,6,7,7,4,0,4,1,5,2,6,3,7,
  ];
  const positions = new Float32Array(edges.flatMap((index) => vertices[index]));
  const normal = rotateVector(item, 0, 0, 1);
  const normals = new Float32Array(positions.length);
  for (let index = 0; index < normals.length; index += 3) normals.set(normal, index);
  bindMesh({ positions, normals }, hexColor("#68aaff"));
  gl.drawArrays(gl.LINES, 0, positions.length / 3);
}

function render() {
  if (!program || !canvas.clientWidth || !canvas.clientHeight) return;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
  const height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, canvas.width, canvas.height);
  updateCamera();
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawGrid();
  for (const item of objects) {
    const mesh = makeMesh(item);
    bindMesh(mesh, hexColor(item.transparent ? item.borderColor : item.color), item.transparent ? 0.24 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.positions.length / 3);
    if (item.border > 0) {
      const border = makeBorderMesh(item);
      bindMesh(border, hexColor(item.borderColor));
      gl.drawArrays(gl.TRIANGLES, 0, border.positions.length / 3);
    }
    if (item.id === selectedId) drawSelection(item);
  }
  emptyState.hidden = objects.length > 0;
  updateSelectionHandles();
}

function project(point) {
  const matrix = camera.viewProjection;
  const [x, y, z] = point;
  const clipX = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
  const clipY = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
  const clipW = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
  if (clipW <= 0) return null;
  return {
    x: (clipX / clipW + 1) * canvas.clientWidth / 2,
    y: (1 - clipY / clipW) * canvas.clientHeight / 2,
  };
}

function updateSelectionHandles() {
  const handles = document.querySelector("#case-handles");
  const item = objects.find((object) => object.id === selectedId);
  handles.hidden = !item;
  if (!item) return;
  const corners = [
    [0, 0],
    [item.width, 0],
    [item.width, item.height],
    [0, item.height],
  ];
  handles.querySelectorAll("[data-corner]").forEach((handle, index) => {
    const position = project(transformPoint(item, ...corners[index], item.depth + 0.3));
    handle.hidden = !position;
    if (position) {
      handle.style.left = `${position.x}px`;
      handle.style.top = `${position.y}px`;
    }
  });
}

function hitTest(x, y) {
  for (const item of [...objects].reverse()) {
    const points = [
      [0, 0, 0], [item.width, 0, 0], [0, item.height, 0], [item.width, item.height, 0],
      [0, 0, item.depth], [item.width, 0, item.depth],
      [0, item.height, item.depth], [item.width, item.height, item.depth],
    ].map(([x, y, z]) => project(transformPoint(item, x, y, z))).filter(Boolean);
    if (!points.length) continue;
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    if (x >= Math.min(...xs)-7 && x <= Math.max(...xs)+7 && y >= Math.min(...ys)-7 && y <= Math.max(...ys)+7) return item;
  }
  return null;
}

function screenToPlane(x, y, planeZ) {
  const ndcX = x / canvas.clientWidth * 2 - 1;
  const ndcY = 1 - y / canvas.clientHeight * 2;
  const tangent = Math.tan(Math.PI / 3.2 / 2);
  const aspect = canvas.clientWidth / canvas.clientHeight;
  const direction = [
    camera.forward[0] + camera.right[0] * ndcX * aspect * tangent + camera.up[0] * ndcY * tangent,
    camera.forward[1] + camera.right[1] * ndcX * aspect * tangent + camera.up[1] * ndcY * tangent,
    camera.forward[2] + camera.right[2] * ndcX * aspect * tangent + camera.up[2] * ndcY * tangent,
  ];
  if (Math.abs(direction[2]) < 0.0001) return null;
  const distance = (planeZ - camera.eye[2]) / direction[2];
  if (distance < 0) return null;
  return [camera.eye[0] + direction[0] * distance, camera.eye[1] + direction[1] * distance];
}

function select(id) {
  selectedId = id;
  renderLayers();
  updateInspector();
  render();
}

function renderLayers() {
  const list = document.querySelector("#case-layer-list");
  list.replaceChildren();
  document.querySelector("#case-empty-layers").hidden = objects.length > 0;
  document.querySelector("#case-layer-count").textContent = objects.length;
  document.querySelector("#case-element-count").textContent = `${objects.length} OBJECT${objects.length === 1 ? "" : "S"}`;
  for (const item of [...objects].reverse()) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = `layer-item${item.id === selectedId ? " selected" : ""}`;
    const symbol = document.createElement("span");
    symbol.className = "layer-symbol";
    symbol.textContent = ({
      circle: "◯",
      custom: "◇",
      triangle: "△",
      hexagon: "⬡",
      capsule: "▰",
      star: "☆",
      line: "━",
    })[item.shape] || "▱";
    const name = document.createElement("span");
    name.className = "layer-name";
    name.textContent = item.name;
    row.append(symbol, name);
    row.addEventListener("click", () => select(item.id));
    list.append(row);
  }
}

function updateInspector() {
  const item = objects.find((object) => object.id === selectedId);
  document.querySelector("#case-inspector-empty").hidden = Boolean(item);
  document.querySelector("#case-inspector").hidden = !item;
  if (!item) return;
  document.querySelector("#case-name").value = item.name;
  document.querySelector("#case-shape").value = item.shape;
  document.querySelector("#case-x").value = item.x;
  document.querySelector("#case-y").value = item.y;
  document.querySelector("#case-width").value = item.width;
  document.querySelector("#case-height").value = item.height;
  document.querySelector("#case-rotation-x").value = item.rotationX;
  document.querySelector("#case-rotation-y").value = item.rotationY;
  document.querySelector("#case-rotation-z").value = item.rotationZ;
  document.querySelector("#case-depth").value = item.depth;
  document.querySelector("#case-depth-label").textContent = `${item.depth} mm`;
  document.querySelector("#case-color").value = item.color;
  document.querySelector("#case-hex").value = item.color;
  document.querySelector("#case-border-color").value = item.borderColor;
  document.querySelector("#case-border-hex").value = item.borderColor;
  document.querySelector("#case-border").value = item.border;
  document.querySelector("#case-border-label").textContent = `${item.border} mm`;
  document.querySelector("#case-radius").value = item.radius;
  document.querySelector("#case-radius-label").textContent = `${item.radius} mm`;
  document.querySelector("#case-hollow").checked = item.hollow;
  item.wall = clamp(item.wall, 1, maxWall(item));
  document.querySelector("#case-wall").value = item.wall;
  document.querySelector("#case-wall").max = maxWall(item);
  document.querySelector("#case-wall-label").textContent = `${item.wall} mm`;
  document.querySelector("#case-outline").checked = item.transparent;
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      version: 5,
      camera: { x: rotationX, y: rotationY },
      objects,
    }));
    const indicator = document.querySelector(".save-indicator");
    indicator.innerHTML = "<i></i> All changes saved";
    indicator.classList.remove("unsaved");
    showToast("3D case design saved in this browser.");
  } catch (error) {
    console.error("Could not save the case design.", error);
    showToast("Could not save draft. Check browser storage.");
  }
}

function updateViewButtons() {
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === activeView);
  });
}

function setView(view) {
  const presets = {
    iso: [24, 32],
    front: [0, 0],
    side: [0, 90],
    top: [89, 0],
  };
  if (!presets[view]) return;
  [rotationX, rotationY] = presets[view];
  activeView = view;
  updateViewButtons();
  setDirty();
  render();
}

function canvasPoint(event) {
  const bounds = canvas.getBoundingClientRect();
  return [event.clientX - bounds.left, event.clientY - bounds.top];
}

function setZoom(nextZoom) {
  zoom = clamp(nextZoom, 0.25, 4);
  render();
  document.querySelector("#zoom-label").textContent = `${Math.round(zoom * 100)}%`;
}

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  setZoom(zoom * Math.exp(-event.deltaY * 0.001));
}, { passive: false });

viewport.querySelectorAll("[data-corner]").forEach((handle) => {
  handle.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const item = objects.find((object) => object.id === selectedId);
    if (!item) return;
    const [x, y] = canvasPoint(event);
    pointerAction = {
      mode: "resize",
      id: item.id,
      corner: Number(handle.dataset.corner),
      startX: x,
      startY: y,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
    };
    viewport.classList.add("resizing");
    handle.setPointerCapture(event.pointerId);
  });
});

canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !program) return;
  const [x, y] = canvasPoint(event);
  const item = hitTest(x, y);
  if (item) {
    select(item.id);
    pointerAction = {
      mode: event.shiftKey ? "resize" : "move",
      corner: 2,
      id: item.id,
      startX: x,
      startY: y,
      world: screenToPlane(x, y, item.depth / 2),
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
    };
  } else {
    select(null);
    pointerAction = {
      mode: "orbit",
      startX: event.clientX,
      startY: event.clientY,
      rotationX,
      rotationY,
    };
    viewport.classList.add("orbiting");
  }
  canvas.setPointerCapture(event.pointerId);
});

viewport.addEventListener("pointermove", (event) => {
  if (!pointerAction || !(event.buttons & 1)) return;
  const [x, y] = canvasPoint(event);
  if (pointerAction.mode === "orbit") {
    rotationX = clamp(pointerAction.rotationX - (event.clientY - pointerAction.startY) * .45, -88, 88);
    rotationY = pointerAction.rotationY + (event.clientX - pointerAction.startX) * .45;
    activeView = "";
    updateViewButtons();
  } else {
    const item = objects.find((object) => object.id === pointerAction.id);
    if (!item) return;
    if (pointerAction.mode === "resize") {
      const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]][pointerAction.corner];
      const dx = (x - pointerAction.startX) / 4 * signs[0];
      const dy = (y - pointerAction.startY) / 4 * signs[1];
      if (item.shape === "circle") {
        const diameter = clamp((pointerAction.width + dx + pointerAction.height + dy) / 2, 1, 300);
        item.width = diameter;
        item.height = diameter;
      } else {
        item.width = clamp(pointerAction.width + dx, 1, 300);
        item.height = clamp(pointerAction.height + dy, 1, 300);
      }
      const localX = signs[0] < 0 ? pointerAction.width - item.width : 0;
      const localDown = signs[1] < 0 ? pointerAction.height - item.height : 0;
      const offset = rotateVector(item, localX, -localDown, 0);
      item.x = clamp(pointerAction.x + offset[0], 0, canvas.clientWidth / unitsPerMm);
      item.y = clamp(pointerAction.y - offset[1], 0, canvas.clientHeight / unitsPerMm);
    } else {
      const world = screenToPlane(x, y, item.depth / 2);
      if (world && pointerAction.world) {
        item.x = clamp(pointerAction.x + world[0] - pointerAction.world[0], 0, canvas.clientWidth / unitsPerMm);
        item.y = clamp(pointerAction.y - (world[1] - pointerAction.world[1]), 0, canvas.clientHeight / unitsPerMm);
      }
    }
  }
  render();
  updateInspector();
});

viewport.addEventListener("pointerup", () => {
  if (pointerAction) setDirty();
  pointerAction = null;
  viewport.classList.remove("orbiting");
  viewport.classList.remove("resizing");
});
viewport.addEventListener("pointercancel", () => {
  pointerAction = null;
  viewport.classList.remove("orbiting");
  viewport.classList.remove("resizing");
});

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => setView(button.dataset.view));
});

document.querySelectorAll("[data-add]").forEach((button) => {
  button.addEventListener("click", () => {
    const shape = button.dataset.add;
    const width = shape === "circle" ? 52 : shape === "line" ? 100 : 84;
    const height = shape === "circle" ? 52 : shape === "line" ? 4 : 58;
    const item = {
      id: `case-${Date.now()}-${objects.length}`,
      name: shape === "custom" ? "Custom shape" : shape === "line" ? "Line / bar" : `${shape[0].toUpperCase()}${shape.slice(1)} shape`,
      shape,
      x: Math.max(0, (canvas.clientWidth / unitsPerMm - width) / 2),
      y: Math.max(0, (canvas.clientHeight / unitsPerMm - height) / 2),
      width,
      height,
      depth: shape === "line" ? 4 : 16,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      color: "#7cc6f5",
      borderColor: "#9bc8ff",
      border: 2,
      radius: 12,
      hollow: false,
      wall: 2,
      transparent: false,
    };
    objects.push(item);
    selectedId = item.id;
    document.querySelectorAll(".shape-tool").forEach((toolButton) => {
      toolButton.classList.toggle("selected", toolButton === button);
    });
    setDirty();
    renderLayers();
    updateInspector();
    render();
  });
});

const propertyControls = {
  "case-name": ["name", "text"],
  "case-shape": ["shape", "text"],
  "case-x": ["x", "number"],
  "case-y": ["y", "number"],
  "case-width": ["width", "number"],
  "case-height": ["height", "number"],
  "case-rotation-x": ["rotationX", "number"],
  "case-rotation-y": ["rotationY", "number"],
  "case-rotation-z": ["rotationZ", "number"],
  "case-depth": ["depth", "number"],
  "case-border": ["border", "number"],
  "case-radius": ["radius", "number"],
  "case-hollow": ["hollow", "checkbox"],
  "case-wall": ["wall", "number"],
  "case-outline": ["transparent", "checkbox"],
};
for (const [id, [property, type]] of Object.entries(propertyControls)) {
  document.querySelector(`#${id}`).addEventListener("input", (event) => {
    const item = objects.find((object) => object.id === selectedId);
    if (!item) return;
    const input = event.currentTarget;
    const rawValue = type === "number" ? Number(input.value) : type === "checkbox" ? input.checked : input.value;
    if (type === "number" && !Number.isFinite(rawValue)) return;
    const limits = {
      x: [0, 10000],
      y: [0, 10000],
      width: [1, 300],
      height: [1, 300],
      rotationX: [-360, 360],
      rotationY: [-360, 360],
      rotationZ: [-360, 360],
      depth: [3, 60],
      border: [0, 12],
      radius: [0, 60],
      wall: [1, maxWall(item)],
    };
    item[property] = type === "number" && limits[property]
      ? clamp(rawValue, ...limits[property])
      : rawValue;
    if (property === "shape" && item.shape === "circle") item.height = item.width = Math.min(item.width, item.height);
    if (item.shape === "circle" && property === "width") item.height = item.width;
    if (item.shape === "circle" && property === "height") item.width = item.height;
    if (property === "width" || property === "height" || property === "depth") item.wall = clamp(item.wall, 1, maxWall(item));
    if (property === "border") document.querySelector("#case-border-label").textContent = `${item.border} mm`;
    if (property === "radius") document.querySelector("#case-radius-label").textContent = `${item.radius} mm`;
    if (property === "depth") document.querySelector("#case-depth-label").textContent = `${item.depth} mm`;
    if (property === "wall") document.querySelector("#case-wall-label").textContent = `${item.wall} mm`;
    if (property === "width" || property === "height" || property === "depth") {
      document.querySelector("#case-wall").max = maxWall(item);
      document.querySelector("#case-wall").value = item.wall;
      document.querySelector("#case-wall-label").textContent = `${item.wall} mm`;
    }
    setDirty();
    if (property === "name") renderLayers();
    else {
      if (property === "shape") updateInspector();
      render();
    }
  });
}

function setColor(property, color, pickerId, textId) {
  if (!/^#[\da-f]{6}$/i.test(color)) return;
  const item = objects.find((object) => object.id === selectedId);
  if (!item) return;
  item[property] = color;
  document.querySelector(`#${pickerId}`).value = color;
  document.querySelector(`#${textId}`).value = color;
  setDirty();
  render();
}

document.querySelector("#case-color").addEventListener("input", (event) => setColor("color", event.target.value, "case-color", "case-hex"));
document.querySelector("#case-hex").addEventListener("change", (event) => setColor("color", event.target.value, "case-color", "case-hex"));
document.querySelector("#case-border-color").addEventListener("input", (event) => setColor("borderColor", event.target.value, "case-border-color", "case-border-hex"));
document.querySelector("#case-border-hex").addEventListener("change", (event) => setColor("borderColor", event.target.value, "case-border-color", "case-border-hex"));

document.querySelector('[data-action="delete"]').addEventListener("click", () => {
  const index = objects.findIndex((item) => item.id === selectedId);
  if (index < 0) return showToast("Select a shape first.");
  objects.splice(index, 1);
  selectedId = null;
  setDirty();
  renderLayers();
  updateInspector();
  render();
});

document.querySelectorAll('[data-action="save"]').forEach((button) => button.addEventListener("click", save));
document.querySelectorAll('[data-action="download"]').forEach((button) => {
  button.addEventListener("click", () => {
    downloadDesign({ version: 5, units: "mm", camera: { x: rotationX, y: rotationY }, objects });
    showToast("3D case design exported.");
  });
});
document.querySelectorAll('[data-action="zoom-in"]').forEach((button) => {
  button.addEventListener("click", () => setZoom(zoom * 1.15));
});
document.querySelectorAll('[data-action="zoom-out"]').forEach((button) => {
  button.addEventListener("click", () => setZoom(zoom / 1.15));
});
document.querySelectorAll('[data-action="center"]').forEach((button) => {
  button.addEventListener("click", () => {
    setZoom(1);
    setView("iso");
  });
});
document.querySelectorAll('[data-action="preview"]').forEach((button) => {
  button.addEventListener("click", () => {
    const overlay = document.querySelector("#preview-overlay");
    const preview = document.querySelector("#preview-canvas");
    try {
      const image = new Image();
      image.className = "case-preview-image";
      image.alt = "Rendered 3D preview of the current PiSpud case design";
      image.src = canvas.toDataURL("image/png");
      preview.replaceChildren(image);
    } catch (error) {
      console.error("Could not capture the 3D case preview.", error);
      return showToast("Could not create preview image.");
    }
    overlay.hidden = false;
    showToast("Previewing the current 3D model.");
  });
});
document.querySelectorAll('[data-action="preview-close"]').forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelector("#preview-overlay").hidden = true;
  });
});
document.querySelector("#preview-overlay").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) event.currentTarget.hidden = true;
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") document.querySelector("#preview-overlay").hidden = true;
});

function renderLayersAndModel() {
  renderLayers();
  updateInspector();
  render();
}

if (gl && program) {
  const resizeObserver = new ResizeObserver(render);
  resizeObserver.observe(canvas);
  updateViewButtons();
  renderLayersAndModel();
}
