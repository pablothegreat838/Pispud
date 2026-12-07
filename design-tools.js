const tool = document.body.dataset.tool;
const storageKeys = {
  ui: "pispud-os-ui-draft",
  case: "pispud-case-draft",
  browser: "pispud-browser-draft",
};

const readDraft = (key, fallback) => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch (error) {
    console.error(`Could not load the ${tool} design draft.`, error);
    return fallback;
  }
};

function toast(message) {
  const element = document.querySelector("#tool-toast");
  element.textContent = message;
  element.classList.add("visible");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("visible"), 2200);
}

function download(filename, data) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setSavedIndicator() {
  const indicator = document.querySelector(".save-indicator");
  if (!indicator) return;
  indicator.innerHTML = "<i></i> Unsaved changes";
  indicator.classList.add("unsaved");
}

function savedIndicator() {
  const indicator = document.querySelector(".save-indicator");
  if (!indicator) return;
  indicator.innerHTML = "<i></i> All changes saved";
  indicator.classList.remove("unsaved");
}

function setZoom(current, delta) {
  const zoom = Math.min(1.5, Math.max(0.5, current + delta));
  const target = document.querySelector("#zoom-label");
  target.textContent = `${Math.round(zoom * 100)}%`;
  const canvas = document.querySelector(
    tool === "ui" ? "#ui-canvas" : tool === "case" ? "#case-canvas" : "#browser-canvas",
  );
  if (tool === "case") {
    canvas.style.setProperty("--case-zoom", String(zoom));
  } else {
    canvas.style.transform = `scale(${zoom})`;
    canvas.dataset.zoom = String(zoom);
  }
  return zoom;
}

function bindCommonActions(save, exportFile, preview, onZoom) {
  let zoom = 1;
  document.querySelectorAll('[data-action="save"]').forEach((button) => {
    button.addEventListener("click", save);
  });
  document.querySelectorAll('[data-action="download"]').forEach((button) => {
    button.addEventListener("click", exportFile);
  });
  document.querySelectorAll('[data-action="preview"]').forEach((button) => {
    button.addEventListener("click", preview);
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
  document.querySelectorAll('[data-action="zoom-in"]').forEach((button) => {
    button.addEventListener("click", () => {
      if (onZoom) onZoom(0.1);
      else zoom = setZoom(zoom, 0.1);
    });
  });
  document.querySelectorAll('[data-action="zoom-out"]').forEach((button) => {
    button.addEventListener("click", () => {
      if (onZoom) onZoom(-0.1);
      else zoom = setZoom(zoom, -0.1);
    });
  });
  document.querySelectorAll('[data-action="center"]').forEach((button) => {
    button.addEventListener("click", () => {
      if (onZoom) onZoom(0);
      else zoom = setZoom(1, 0);
      toast("Canvas fitted to workspace.");
    });
  });
}

function initUiDesigner() {
  const canvas = document.querySelector("#ui-canvas");
  const savedElements = readDraft(storageKeys.ui, []);
  const elements = Array.isArray(savedElements)
    ? savedElements.filter((item) => item && typeof item === "object" && !Array.isArray(item))
    : [];
  let selectedId = null;
  let pointerAction = null;
  let zoom = 1;
  let nextId = 1;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const selected = () => elements.find((item) => item.id === selectedId);

  function save() {
    try {
      localStorage.setItem(storageKeys.ui, JSON.stringify(elements));
      savedIndicator();
      toast("UI draft saved in this browser.");
    } catch (error) {
      console.error("Could not save the UI draft.", error);
      toast("Could not save draft. Check browser storage.");
    }
  }

  function updateInspector() {
    const item = selected();
    document.querySelector("#inspector-empty").hidden = Boolean(item);
    document.querySelector("#ui-inspector").hidden = !item;
    if (!item) return;
    document.querySelector("#ui-name").value = item.name;
    document.querySelector("#ui-text").value = item.label;
    document.querySelector("#ui-x").value = Math.round(item.x);
    document.querySelector("#ui-y").value = Math.round(item.y);
    document.querySelector("#ui-width").value = Math.round(item.width);
    document.querySelector("#ui-height").value = Math.round(item.height);
    document.querySelector("#ui-width").min = item.type === "shape" && item.shape === "line" ? 1 : 28;
    document.querySelector("#ui-height").min = item.type === "shape" && item.shape === "line" ? 1 : 24;
    document.querySelector("#ui-rotation").value = item.rotation ?? 0;
    document.querySelector("#ui-shape-field").hidden = item.type !== "shape";
    document.querySelector("#ui-shape").value = item.shape ?? "rounded";
    document.querySelector("#ui-radius-field").hidden = item.type === "shape" && item.shape !== "rounded";
    document.querySelector("#ui-color").value = item.color;
    document.querySelector("#ui-hex").value = item.color;
    document.querySelector("#ui-radius").value = String(item.radius ?? 8);
    document.querySelector("#ui-opacity").value = item.opacity ?? 100;
    document.querySelector("#ui-opacity-label").textContent = `${item.opacity ?? 100}%`;
  }

  function renderLayers() {
    const container = document.querySelector("#layer-list");
    container.replaceChildren();
    document.querySelector("#empty-layers").hidden = elements.length > 0;
    document.querySelector("#layer-count").textContent = elements.length;
    document.querySelector("#element-count").textContent = `${elements.length} ELEMENT${elements.length === 1 ? "" : "S"}`;
    for (const item of [...elements].reverse()) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = `layer-item${item.id === selectedId ? " selected" : ""}`;
      const symbol = document.createElement("span");
      symbol.className = "layer-symbol";
      symbol.textContent = item.type === "text" ? "T" : item.type === "button" ? "▰" : item.type === "card" ? "▤" : ({
        circle: "◯",
        triangle: "△",
        hexagon: "⬡",
        star: "☆",
        diamond: "◇",
        line: "━",
      })[item.shape] || "▱";
      const name = document.createElement("span");
      name.className = "layer-name";
      name.textContent = item.name;
      row.append(symbol, name);
      row.addEventListener("click", () => select(item.id));
      container.append(row);
    }
  }

  function render() {
    canvas.querySelectorAll(".design-node").forEach((node) => node.remove());
    canvas.querySelector(".canvas-empty").hidden = elements.length > 0;
    for (const item of elements) {
      const node = document.createElement("div");
      node.className = `design-node node-${item.type}${item.type === "shape" ? ` ui-shape-${item.shape || "rounded"}` : ""}${item.id === selectedId ? " selected" : ""}`;
      node.dataset.id = item.id;
      node.style.left = `${item.x}px`;
      node.style.top = `${item.y}px`;
      node.style.width = `${item.width}px`;
      node.style.height = `${item.height}px`;
      node.style.transform = `rotate(${item.rotation ?? 0}deg)`;
      node.style.opacity = String((item.opacity ?? 100) / 100);
      if (item.type !== "shape" || item.shape === "rounded") node.style.borderRadius = `${item.radius ?? 8}px`;
      if (item.type === "shape") node.style.backgroundColor = item.color;
      if (item.type === "button") {
        node.style.backgroundColor = item.color;
        node.style.color = item.textColor || "#071426";
      }
      if (item.type === "text") {
        node.style.color = item.color;
        node.style.fontSize = `${item.fontSize || 16}px`;
      }
      if (item.type === "card") {
        node.style.borderColor = `${item.color}70`;
        node.style.setProperty("--card-accent", item.color);
      }
      if (item.type === "card") node.append(document.createTextNode(item.label));
      else node.textContent = item.label;

      ["nw", "ne", "se", "sw"].forEach((corner, index) => {
        const handle = document.createElement("span");
        handle.className = `resize-handle resize-${corner}`;
        handle.dataset.corner = String(index);
        handle.setAttribute("aria-label", `Resize from ${corner}`);
        node.append(handle);
      });

      node.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        select(item.id);
        const handle = event.target.closest(".resize-handle");
        pointerAction = {
          id: item.id,
          mode: handle ? "resize" : "move",
          corner: handle ? Number(handle.dataset.corner) : null,
          startX: event.clientX,
          startY: event.clientY,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
        };
        node.setPointerCapture(event.pointerId);
      });
      node.addEventListener("pointermove", (event) => {
        if (!pointerAction || pointerAction.id !== item.id || !(event.buttons & 1)) return;
        const screenDx = (event.clientX - pointerAction.startX) / zoom;
        const screenDy = (event.clientY - pointerAction.startY) / zoom;
        const angle = (item.rotation ?? 0) * Math.PI / 180;
        const dx = screenDx * Math.cos(angle) + screenDy * Math.sin(angle);
        const dy = -screenDx * Math.sin(angle) + screenDy * Math.cos(angle);
        if (pointerAction.mode === "move") {
          item.x = Math.round(clamp(pointerAction.x + screenDx, 0, Math.max(0, canvas.clientWidth - item.width)));
          item.y = Math.round(clamp(pointerAction.y + screenDy, 0, Math.max(0, canvas.clientHeight - item.height)));
          node.style.left = `${item.x}px`;
          node.style.top = `${item.y}px`;
        } else {
          const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]][pointerAction.corner];
          const right = pointerAction.x + pointerAction.width;
          const bottom = pointerAction.y + pointerAction.height;
          const maxWidth = signs[0] < 0 ? right : canvas.clientWidth - pointerAction.x;
          const maxHeight = signs[1] < 0 ? bottom : canvas.clientHeight - pointerAction.y;
          const minHeight = item.type === "shape" && item.shape === "line" ? 1 : 24;
          item.width = Math.round(clamp(pointerAction.width + dx * signs[0], 28, Math.max(28, maxWidth)));
          item.height = Math.round(clamp(pointerAction.height + dy * signs[1], minHeight, Math.max(minHeight, maxHeight)));
          const centerDx = (pointerAction.width - item.width) / 2;
          const centerDy = (pointerAction.height - item.height) / 2;
          const anchorDx = -signs[0] * centerDx;
          const anchorDy = -signs[1] * centerDy;
          item.x = Math.round(pointerAction.x + centerDx + anchorDx * Math.cos(angle) - anchorDy * Math.sin(angle));
          item.y = Math.round(pointerAction.y + centerDy + anchorDx * Math.sin(angle) + anchorDy * Math.cos(angle));
          item.x = clamp(item.x, 0, Math.max(0, canvas.clientWidth - item.width));
          item.y = clamp(item.y, 0, Math.max(0, canvas.clientHeight - item.height));
          node.style.left = `${item.x}px`;
          node.style.top = `${item.y}px`;
          node.style.width = `${item.width}px`;
          node.style.height = `${item.height}px`;
          updateInspector();
        }
      });
      node.addEventListener("pointerup", () => {
        if (pointerAction) {
          pointerAction = null;
          setSavedIndicator();
          renderLayers();
          updateInspector();
        }
      });
      node.addEventListener("pointercancel", () => {
        pointerAction = null;
      });
      canvas.append(node);
    }
    renderLayers();
    updateInspector();
  }

  function select(id) {
    selectedId = id;
    canvas.querySelectorAll(".design-node").forEach((node) => {
      node.classList.toggle("selected", node.dataset.id === id);
    });
    renderLayers();
    updateInspector();
  }

  function applyZoom(value) {
    zoom = clamp(value, 0.5, 2);
    canvas.style.transform = `scale(${zoom})`;
    canvas.dataset.zoom = String(zoom);
    document.querySelector("#zoom-label").textContent = `${Math.round(zoom * 100)}%`;
  }

  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    applyZoom(zoom * Math.exp(-event.deltaY * 0.001));
  }, { passive: false });

  function add(type, shapeVariant) {
    const shapeDefaults = {
      rounded: { label: "", width: 90, height: 70, color: "#7cc6f5", radius: 14 },
      rectangle: { label: "", width: 90, height: 70, color: "#7cc6f5", radius: 0 },
      circle: { label: "", width: 72, height: 72, color: "#7cc6f5", radius: 36 },
      triangle: { label: "", width: 90, height: 78, color: "#7cc6f5", radius: 0 },
      hexagon: { label: "", width: 94, height: 78, color: "#7cc6f5", radius: 0 },
      star: { label: "", width: 82, height: 82, color: "#68aaff", radius: 0 },
      diamond: { label: "", width: 82, height: 82, color: "#7cc6f5", radius: 0 },
      line: { label: "", width: 120, height: 4, color: "#68aaff", radius: 0 },
    };
    const defaultsByType = {
      text: { label: "Heading", width: 180, height: 42, color: "#e6eefb", radius: 0 },
      button: { label: "Get started", width: 130, height: 42, color: "#68aaff", radius: 8 },
      card: { label: "Card title", width: 180, height: 112, color: "#7cc6f5", radius: 9 },
    };
    const shape = shapeVariant || "rounded";
    const defaults = type === "shape" ? shapeDefaults[shape] : defaultsByType[type];
    if (!defaults) return;
    const item = {
      id: `ui-${Date.now()}-${nextId++}`,
      name: `${type[0].toUpperCase()}${type.slice(1)} ${elements.length + 1}`,
      type,
      x: 45 + (elements.length % 5) * 22,
      y: 50 + (elements.length % 5) * 18,
      opacity: 100,
      rotation: 0,
      ...defaults,
    };
    if (type === "shape") item.shape = shape;
    elements.push(item);
    selectedId = item.id;
    if (type === "shape") {
      document.querySelectorAll(".shape-tool").forEach((button) => {
        button.classList.toggle("selected", button.dataset.shape === shape);
      });
    }
    setSavedIndicator();
    render();
  }

  document.querySelectorAll("[data-add]").forEach((button) => {
    button.addEventListener("click", () => add(button.dataset.add, button.dataset.shape));
  });
  const bindings = {
    "ui-name": ["name", "text"],
    "ui-text": ["label", "text"],
    "ui-x": ["x", "number"],
    "ui-y": ["y", "number"],
    "ui-width": ["width", "number"],
    "ui-height": ["height", "number"],
    "ui-rotation": ["rotation", "number"],
    "ui-shape": ["shape", "text"],
    "ui-radius": ["radius", "number"],
    "ui-opacity": ["opacity", "number"],
  };
  for (const [id, [property, inputType]] of Object.entries(bindings)) {
    const input = document.getElementById(id);
    input.addEventListener("input", () => {
      const item = selected();
      if (!item) return;
      const value = inputType === "number" ? Number(input.value) : input.value;
      if (inputType === "number" && !Number.isFinite(value)) return;
      const previousShape = item.shape;
      const limits = {
        x: [0, Math.max(0, canvas.clientWidth - item.width)],
        y: [0, Math.max(0, canvas.clientHeight - item.height)],
        width: [28, Math.max(28, canvas.clientWidth - item.x)],
        height: [
          item.type === "shape" && item.shape === "line" ? 1 : 24,
          Math.max(item.type === "shape" && item.shape === "line" ? 1 : 24, canvas.clientHeight - item.y),
        ],
        rotation: [-360, 360],
        radius: [0, 999],
        opacity: [10, 100],
      };
      item[property] = inputType === "number" && limits[property]
        ? Math.round(clamp(value, ...limits[property]))
        : value;
      if (property === "shape" && item.type === "shape") {
        if (item.shape === "line") item.height = 4;
        else if (previousShape === "line") item.height = 70;
      }
      if (property === "opacity") document.querySelector("#ui-opacity-label").textContent = `${item.opacity}%`;
      setSavedIndicator();
      if (property === "name") renderLayers();
      else render();
    });
  }
  const updateColor = (value) => {
    const item = selected();
    if (!item || !/^#[\da-f]{6}$/i.test(value)) return;
    item.color = value;
    document.querySelector("#ui-color").value = value;
    document.querySelector("#ui-hex").value = value;
    setSavedIndicator();
    render();
  };
  document.querySelector("#ui-color").addEventListener("input", (event) => updateColor(event.target.value));
  document.querySelector("#ui-hex").addEventListener("change", (event) => updateColor(event.target.value));
  document.querySelector('[data-action="delete"]').addEventListener("click", () => {
    const index = elements.findIndex((item) => item.id === selectedId);
    if (index < 0) return toast("Select an element first.");
    elements.splice(index, 1);
    selectedId = null;
    setSavedIndicator();
    render();
  });

  function showPreview() {
    const preview = document.querySelector("#preview-canvas");
    preview.replaceChildren(...[...canvas.children]
      .filter((child) => child.classList.contains("design-node"))
      .map((child) => {
        const clone = child.cloneNode(true);
        clone.classList.remove("selected");
        clone.querySelectorAll(".resize-handle").forEach((handle) => handle.remove());
        return clone;
      }));
    document.querySelector("#preview-overlay").hidden = false;
  }
  bindCommonActions(
    save,
    () => {
      download("pispud-ui-design.json", { version: 1, canvas: { width: canvas.clientWidth, height: canvas.clientHeight }, elements });
      toast("UI design exported.");
    },
    showPreview,
    (delta) => applyZoom(delta === 0 ? 1 : zoom + delta),
  );

  elements.forEach((item, index) => {
    if (!item.id) item.id = `ui-legacy-${index}`;
    if (!item.name) item.name = `${item.type || "Element"} ${index + 1}`;
    if (!item.type || !["text", "button", "shape", "card"].includes(item.type)) item.type = "shape";
    if (!Number.isFinite(item.x)) item.x = 40 + index * 15;
    if (!Number.isFinite(item.y)) item.y = 40 + index * 15;
    if (!Number.isFinite(item.width)) item.width = 100;
    if (!Number.isFinite(item.height)) item.height = 40;
    if (!Number.isFinite(item.rotation)) item.rotation = 0;
    item.rotation = clamp(item.rotation, -360, 360);
    if (item.type === "shape" && !["rounded", "rectangle", "circle", "triangle", "hexagon", "star", "diamond", "line"].includes(item.shape)) item.shape = "rounded";
    if (!item.color || !/^#[\da-f]{6}$/i.test(item.color)) item.color = "#68aaff";
    if (typeof item.label !== "string") item.label = "Element";
  });
  render();
}

function initCaseDesigner() {
  const canvas = document.querySelector("#case-canvas");
  const oldDraft = readDraft(storageKeys.case, null);
  const savedObjects = Array.isArray(oldDraft)
    ? oldDraft.filter((item) => item && typeof item === "object" && !Array.isArray(item))
    : Array.isArray(oldDraft?.objects)
      ? oldDraft.objects.filter((item) => item && typeof item === "object" && !Array.isArray(item))
      : oldDraft && Number.isFinite(oldDraft.width)
    ? [{
        id: "case-migrated-1",
        name: "Case body",
        shape: oldDraft.type === "rectangle" ? "rectangle" : oldDraft.type === "circle" ? "circle" : "rounded",
        x: 35,
        y: 30,
        width: Number(oldDraft.width),
        height: Number(oldDraft.height),
        color: oldDraft.color || "#7cc6f5",
        borderColor: "#9bc8ff",
        border: 2,
        radius: 12,
        transparent: false,
      }]
    : [];
  const objects = savedObjects;
  let selectedId = null;
  let pointerAction = null;
  let orbitAction = null;
  let zoom = 1;
  let rotationX = Number.isFinite(oldDraft?.camera?.x) ? oldDraft.camera.x : -24;
  let rotationY = Number.isFinite(oldDraft?.camera?.y) ? oldDraft.camera.y : 32;
  const pxPerMm = 2.5;
  const selected = () => objects.find((item) => item.id === selectedId);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function save() {
    try {
      localStorage.setItem(storageKeys.case, JSON.stringify({
        version: 2,
        camera: { x: rotationX, y: rotationY },
        objects,
      }));
      savedIndicator();
      toast("Case concept saved in this browser.");
    } catch (error) {
      console.error("Could not save the case concept.", error);
      toast("Could not save draft. Check browser storage.");
    }
  }

  function updateInspector() {
    const item = selected();
    document.querySelector("#case-inspector-empty").hidden = Boolean(item);
    document.querySelector("#case-inspector").hidden = !item;
    if (!item) return;
    document.querySelector("#case-name").value = item.name;
    document.querySelector("#case-shape").value = item.shape;
    document.querySelector("#case-x").value = item.x;
    document.querySelector("#case-y").value = item.y;
    document.querySelector("#case-width").value = item.width;
    document.querySelector("#case-height").value = item.height;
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
    document.querySelector("#case-outline").checked = item.transparent;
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
      symbol.textContent = item.shape === "circle" ? "◯" : item.shape === "custom" ? "◇" : "▱";
      const name = document.createElement("span");
      name.className = "layer-name";
      name.textContent = item.name;
      row.append(symbol, name);
      row.addEventListener("click", () => select(item.id));
      list.append(row);
    }
  }

  function render() {
    canvas.querySelectorAll(".case-node").forEach((node) => node.remove());
    canvas.querySelector(".canvas-empty").hidden = objects.length > 0;
    for (const item of objects) {
      const node = document.createElement("div");
      node.className = `case-node${item.id === selectedId ? " selected" : ""}`;
      node.dataset.id = item.id;
      node.dataset.shape = item.shape;
      node.dataset.transparent = String(Boolean(item.transparent));
      node.style.left = `${item.x * pxPerMm}px`;
      node.style.top = `${item.y * pxPerMm}px`;
      node.style.width = `${item.width * pxPerMm}px`;
      node.style.height = `${item.height * pxPerMm}px`;
      node.style.setProperty("--case-width", `${item.width * pxPerMm}px`);
      node.style.setProperty("--case-height", `${item.height * pxPerMm}px`);
      node.style.setProperty("--case-depth", `${item.depth * pxPerMm}px`);
      node.style.setProperty("--case-color", item.color);
      node.style.setProperty("--case-border-color", item.borderColor);
      node.style.setProperty("--case-border", `${Math.max(0, item.border * pxPerMm / 2.5)}px`);
      node.style.setProperty("--case-radius", `${item.shape === "rounded" ? item.radius * pxPerMm / 2.5 : 0}px`);
      for (const faceName of ["back", "left", "right", "top", "bottom", "front"]) {
        const face = document.createElement("span");
        face.className = `case-face case-${faceName}`;
        node.append(face);
      }
      const handle = document.createElement("span");
      handle.className = "resize-handle";
      handle.setAttribute("aria-label", "Resize object");
      node.append(handle);
      node.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        select(item.id);
        pointerAction = {
          id: item.id,
          mode: event.target === handle ? "resize" : "move",
          startX: event.clientX,
          startY: event.clientY,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
        };
        node.setPointerCapture(event.pointerId);
      });
      node.addEventListener("pointermove", (event) => {
        if (!pointerAction || pointerAction.id !== item.id || !(event.buttons & 1)) return;
        const dx = (event.clientX - pointerAction.startX) / (pxPerMm * zoom);
        const dy = (event.clientY - pointerAction.startY) / (pxPerMm * zoom);
        if (pointerAction.mode === "move") {
          item.x = clamp(pointerAction.x + dx, 0, Math.max(0, canvas.clientWidth / pxPerMm - item.width));
          item.y = clamp(pointerAction.y + dy, 0, Math.max(0, canvas.clientHeight / pxPerMm - item.height));
          node.style.left = `${item.x * pxPerMm}px`;
          node.style.top = `${item.y * pxPerMm}px`;
        } else {
          item.width = clamp(pointerAction.width + dx, 5, canvas.clientWidth / pxPerMm);
          item.height = clamp(pointerAction.height + dy, 5, canvas.clientHeight / pxPerMm);
          if (item.shape === "circle") {
            const diameter = Math.min(item.width, item.height);
            item.width = diameter;
            item.height = diameter;
          }
          node.style.width = `${item.width * pxPerMm}px`;
          node.style.height = `${item.height * pxPerMm}px`;
          updateInspector();
        }
      });
      node.addEventListener("pointerup", () => {
        pointerAction = null;
        setSavedIndicator();
        renderLayers();
        updateInspector();
      });
      node.addEventListener("pointercancel", () => {
        pointerAction = null;
      });
      canvas.append(node);
    }
    renderLayers();
    updateInspector();
  }

  function updateCamera() {
    canvas.style.setProperty("--case-rot-x", `${rotationX}deg`);
    canvas.style.setProperty("--case-rot-y", `${rotationY}deg`);
    document.querySelectorAll("[data-view]").forEach((button) => {
      button.classList.toggle("active", button.dataset.view === activeView);
    });
  }

  let activeView = "iso";
  function setView(view) {
    const views = {
      iso: [-24, 32],
      front: [0, 0],
      side: [0, 90],
      top: [-89, 0],
    };
    if (!views[view]) return;
    [rotationX, rotationY] = views[view];
    activeView = view;
    updateCamera();
    setSavedIndicator();
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.target !== canvas || event.button !== 0) return;
    orbitAction = { x: event.clientX, y: event.clientY, rotationX, rotationY };
    canvas.classList.add("orbiting");
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!orbitAction || !(event.buttons & 1)) return;
    const dx = event.clientX - orbitAction.x;
    const dy = event.clientY - orbitAction.y;
    rotationX = clamp(orbitAction.rotationX - dy * 0.45, -88, 88);
    rotationY = orbitAction.rotationY + dx * 0.45;
    activeView = "";
    updateCamera();
  });
  canvas.addEventListener("pointerup", () => {
    if (orbitAction) setSavedIndicator();
    orbitAction = null;
    canvas.classList.remove("orbiting");
  });
  canvas.addEventListener("pointercancel", () => {
    orbitAction = null;
    canvas.classList.remove("orbiting");
  });
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });

  function select(id) {
    selectedId = id;
    canvas.querySelectorAll(".case-node").forEach((node) => {
      node.classList.toggle("selected", node.dataset.id === id);
    });
    renderLayers();
    updateInspector();
  }

  function add(shape) {
    document.querySelectorAll(".shape-tool").forEach((button) => {
      button.classList.toggle("selected", button.dataset.add === shape);
    });
    const width = shape === "circle" ? 52 : 84;
    const height = shape === "circle" ? 52 : 58;
    const item = {
      id: `case-${Date.now()}-${objects.length}`,
      name: shape === "custom" ? "Custom shape" : `${shape[0].toUpperCase()}${shape.slice(1)} shape`,
      shape,
      x: Math.max(0, (canvas.clientWidth / pxPerMm - width) / 2 + (objects.length % 4) * 10),
      y: Math.max(0, (canvas.clientHeight / pxPerMm - height) / 2 + (objects.length % 4) * 8),
      width,
      height,
      depth: 16,
      color: "#7cc6f5",
      borderColor: "#9bc8ff",
      border: 2,
      radius: 12,
      transparent: false,
    };
    objects.push(item);
    selectedId = item.id;
    setSavedIndicator();
    render();
  }

  document.querySelectorAll("[data-add]").forEach((button) => {
    button.addEventListener("click", () => add(button.dataset.add));
  });
  const bindings = {
    "case-name": ["name", "text"],
    "case-shape": ["shape", "text"],
    "case-x": ["x", "number"],
    "case-y": ["y", "number"],
    "case-width": ["width", "number"],
    "case-height": ["height", "number"],
    "case-depth": ["depth", "number"],
    "case-border": ["border", "number"],
    "case-radius": ["radius", "number"],
    "case-outline": ["transparent", "checkbox"],
  };
  for (const [id, [property, type]] of Object.entries(bindings)) {
    const input = document.getElementById(id);
    input.addEventListener("input", () => {
      const item = selected();
      if (!item) return;
      item[property] = type === "number" ? Number(input.value) : type === "checkbox" ? input.checked : input.value;
      if (property === "shape" && item.shape === "circle") {
        const diameter = Math.min(item.width, item.height);
        item.width = diameter;
        item.height = diameter;
      } else if (item.shape === "circle" && property === "width") {
        item.height = item.width;
      } else if (item.shape === "circle" && property === "height") {
        item.width = item.height;
      }
      if (property === "border") document.querySelector("#case-border-label").textContent = `${item.border} mm`;
      if (property === "radius") document.querySelector("#case-radius-label").textContent = `${item.radius} mm`;
      if (property === "depth") document.querySelector("#case-depth-label").textContent = `${item.depth} mm`;
      setSavedIndicator();
      if (property === "name") renderLayers();
      else render();
    });
  }
  const updateColor = (property, color, hexId) => {
    if (!/^#[\da-f]{6}$/i.test(color)) return;
    const item = selected();
    if (!item) return;
    item[property] = color;
    const pickerId = property === "color" ? "case-color" : "case-border-color";
    document.getElementById(pickerId).value = color;
    document.getElementById(hexId).value = color;
    setSavedIndicator();
    render();
  };
  document.querySelector("#case-color").addEventListener("input", (event) => updateColor("color", event.target.value, "case-hex"));
  document.querySelector("#case-hex").addEventListener("change", (event) => updateColor("color", event.target.value, "case-hex"));
  document.querySelector("#case-border-color").addEventListener("input", (event) => updateColor("borderColor", event.target.value, "case-border-hex"));
  document.querySelector("#case-border-hex").addEventListener("change", (event) => updateColor("borderColor", event.target.value, "case-border-hex"));
  document.querySelector('[data-action="delete"]').addEventListener("click", () => {
    const index = objects.findIndex((item) => item.id === selectedId);
    if (index < 0) return toast("Select an object first.");
    objects.splice(index, 1);
    selectedId = null;
    setSavedIndicator();
    render();
  });

  function showPreview() {
    const preview = document.querySelector("#preview-canvas");
    preview.style.setProperty("--case-rot-x", `${rotationX}deg`);
    preview.style.setProperty("--case-rot-y", `${rotationY}deg`);
    preview.style.setProperty("--case-zoom", "0.8");
    preview.replaceChildren(...[...canvas.children]
      .filter((child) => child.classList.contains("case-node"))
      .map((child) => {
        const clone = child.cloneNode(true);
        clone.classList.remove("selected");
        clone.querySelector(".resize-handle")?.remove();
        return clone;
      }));
    document.querySelector("#preview-overlay").hidden = false;
  }
  bindCommonActions(
    save,
    () => {
      download("pispud-case-design.json", {
        version: 2,
        units: "mm",
        camera: { x: rotationX, y: rotationY },
        objects,
      });
      toast("Case design exported.");
    },
    showPreview,
    (delta) => {
      zoom = delta === 0 ? 1 : clamp(zoom + delta, 0.5, 1.5);
      setZoom(zoom, 0);
    },
  );

  objects.forEach((item, index) => {
    if (!item.id) item.id = `case-legacy-${index}`;
    item.name ||= "Case shape";
    if (!["rounded", "rectangle", "circle", "custom"].includes(item.shape)) item.shape = "rounded";
    item.x = Number.isFinite(item.x) ? item.x : 30;
    item.y = Number.isFinite(item.y) ? item.y : 30;
    item.width = Number.isFinite(item.width) ? item.width : 80;
    item.height = Number.isFinite(item.height) ? item.height : 60;
    item.depth = Number.isFinite(item.depth) ? item.depth : 16;
    item.color ||= "#7cc6f5";
    item.borderColor ||= "#9bc8ff";
    item.border = Number.isFinite(item.border) ? item.border : 2;
    item.radius = Number.isFinite(item.radius) ? item.radius : 12;
    item.transparent = Boolean(item.transparent);
  });
  updateCamera();
  render();
}

function initBrowserBuilder() {
  const stored = readDraft(storageKeys.browser, {});
  const saved = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  const design = {
    name: typeof saved.name === "string" ? saved.name : "Spud Browser",
    color: /^#[\da-f]{6}$/i.test(saved.color || "") ? saved.color : "#68aaff",
    style: ["soft", "sharp", "pill"].includes(saved.style) ? saved.style : "soft",
    title: typeof saved.title === "string" ? saved.title : "A fresh start.",
    layout: ["tiles", "list", "focus"].includes(saved.layout) ? saved.layout : "tiles",
    shortcuts: Array.isArray(saved.shortcuts)
      ? saved.shortcuts.filter((shortcut) =>
          shortcut &&
          typeof shortcut.name === "string" &&
          typeof shortcut.url === "string" &&
          shortcut.url.startsWith("https://"),
        )
      : Array.isArray(saved.links)
        ? saved.links
            .filter((link) =>
              link &&
              typeof link.label === "string" &&
              typeof link.url === "string" &&
              link.url.startsWith("https://"),
            )
            .map((link, index) => ({
              id: `shortcut-old-${index}`,
              name: link.label,
              url: link.url,
            }))
        : [],
  };

  function save() {
    try {
      localStorage.setItem(storageKeys.browser, JSON.stringify(design));
      savedIndicator();
      toast("Browser design saved in this browser.");
    } catch (error) {
      console.error("Could not save the browser design.", error);
      toast("Could not save draft. Check browser storage.");
    }
  }

  function renderShortcuts() {
    const list = document.querySelector("#browser-shortcuts");
    list.replaceChildren();
    list.className = `browser-shortcuts ${design.layout}-layout`;
    document.querySelector("#browser-shortcut-count").textContent = design.shortcuts.length;
    document.querySelector("#browser-status").textContent = `${design.shortcuts.length} SHORTCUT${design.shortcuts.length === 1 ? "" : "S"}`;
    const layerList = document.querySelector("#shortcut-layers");
    layerList.replaceChildren();
    for (const [index, shortcut] of design.shortcuts.entries()) {
      const tile = document.createElement("a");
      tile.className = "browser-shortcut";
      tile.href = shortcut.url;
      tile.target = "_blank";
      tile.rel = "noopener noreferrer";
      const icon = document.createElement("span");
      icon.className = "shortcut-icon";
      icon.textContent = shortcut.name.slice(0, 1).toUpperCase();
      const name = document.createElement("span");
      name.textContent = shortcut.name;
      tile.append(icon, name);
      list.append(tile);

      const layer = document.createElement("div");
      layer.className = "shortcut-layer";
      const layerName = document.createElement("span");
      layerName.textContent = shortcut.name;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remove ${shortcut.name}`);
      remove.addEventListener("click", () => {
        design.shortcuts.splice(index, 1);
        setSavedIndicator();
        renderShortcuts();
      });
      layer.append(layerName, remove);
      layerList.append(layer);
    }
  }

  function render() {
    const canvas = document.querySelector("#browser-canvas");
    canvas.className = `browser-canvas style-${design.style}`;
    canvas.style.setProperty("--browser-accent", design.color);
    document.querySelector("#browser-name").value = design.name;
    document.querySelector("#browser-color").value = design.color;
    document.querySelector("#browser-hex").value = design.color;
    document.querySelector("#browser-style").value = design.style;
    document.querySelector("#browser-title").value = design.title;
    document.querySelector("#tab-name").textContent = design.name;
    document.querySelector("#browser-page-title").textContent = design.title;
    document.querySelectorAll("[data-layout]").forEach((button) => {
      button.classList.toggle("selected", button.dataset.layout === design.layout);
    });
    renderShortcuts();
  }

  document.querySelector("#browser-name").addEventListener("input", (event) => {
    design.name = event.target.value;
    setSavedIndicator();
    render();
  });
  document.querySelector("#browser-title").addEventListener("input", (event) => {
    design.title = event.target.value;
    setSavedIndicator();
    render();
  });
  document.querySelector("#browser-style").addEventListener("change", (event) => {
    design.style = event.target.value;
    setSavedIndicator();
    render();
  });
  const setColor = (color) => {
    if (!/^#[\da-f]{6}$/i.test(color)) return;
    design.color = color;
    setSavedIndicator();
    render();
  };
  document.querySelector("#browser-color").addEventListener("input", (event) => setColor(event.target.value));
  document.querySelector("#browser-hex").addEventListener("change", (event) => setColor(event.target.value));
  document.querySelectorAll("[data-layout]").forEach((button) => {
    button.addEventListener("click", () => {
      design.layout = button.dataset.layout;
      setSavedIndicator();
      render();
    });
  });
  document.querySelector('[data-action="add-shortcut"]').addEventListener("click", () => {
    const nameInput = document.querySelector("#shortcut-name");
    const urlInput = document.querySelector("#shortcut-url");
    const name = nameInput.value.trim();
    let url;
    try {
      url = new URL(urlInput.value.trim());
    } catch {
      return toast("Enter a name and a valid HTTPS address.");
    }
    if (!name || url.protocol !== "https:") return toast("Enter a name and a valid HTTPS address.");
    design.shortcuts.push({ id: `shortcut-${Date.now()}-${design.shortcuts.length}`, name: name.slice(0, 24), url: url.href });
    nameInput.value = "";
    urlInput.value = "";
    setSavedIndicator();
    render();
  });

  function showPreview() {
    const preview = document.querySelector("#preview-browser");
    const clone = document.querySelector("#browser-canvas").cloneNode(true);
    clone.style.transform = "";
    clone.dataset.zoom = "1";
    preview.replaceChildren(clone);
    document.querySelector("#preview-overlay").hidden = false;
  }
  bindCommonActions(
    save,
    () => {
      download("pispud-browser-design.json", { version: 1, ...design });
      toast("Browser design exported.");
    },
    showPreview,
  );
  render();
}

if (tool === "ui") initUiDesigner();
if (tool === "case") initCaseDesigner();
if (tool === "browser") initBrowserBuilder();
