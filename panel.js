const storageKeys = {
  ui: "pispud-os-ui-draft",
  case: "pispud-case-draft",
  browser: "pispud-browser-draft",
};

const getSaved = (key, fallback) => {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch (error) {
    console.error("Could not read the saved local design.", error);
    return fallback;
  }
};

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setStatus(id, message, isError = false) {
  const element = document.querySelector(`#${id}`);
  element.textContent = message;
  element.style.color = isError ? "#f09181" : "";
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

function initUiDesigner() {
  const stage = document.querySelector("#ui-stage");
  const elements = getSaved(storageKeys.ui, []);
  let selectedId = null;
  let drag = null;
  let resizeObserver;

  const persist = () => localStorage.setItem(storageKeys.ui, JSON.stringify(elements));

  function selectElement(id) {
    selectedId = id;
    const selected = elements.find((item) => item.id === id);
    if (selected) {
      document.querySelector("#ui-type").value = selected.type;
      document.querySelector("#ui-label").value = selected.label;
      document.querySelector("#ui-color").value = selected.color;
    }
    stage.querySelectorAll(".design-element").forEach((element) => {
      element.classList.toggle("selected", element.dataset.id === id);
    });
  }

  function render() {
    stage.querySelectorAll(".design-element").forEach((element) => element.remove());
    stage.querySelector(".stage-hint").hidden = elements.length > 0;
    resizeObserver?.disconnect();
    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const element = elements.find((item) => item.id === entry.target.dataset.id);
        if (!element) continue;
        element.width = Math.round(entry.contentRect.width);
        element.height = Math.round(entry.contentRect.height);
      }
    });

    for (const item of elements) {
      const element = document.createElement("div");
      element.className = `design-element element-${item.type}`;
      element.dataset.id = item.id;
      element.textContent = item.label;
      element.style.left = `${item.x}px`;
      element.style.top = `${item.y}px`;
      element.style.width = `${item.width}px`;
      element.style.height = `${item.height}px`;
      element.style.backgroundColor = item.type === "text" ? "transparent" : item.color;
      element.style.color = item.type === "text" ? item.color : "#131713";
      element.style.borderRadius = item.type === "shape" ? "12px" : "";
      element.classList.toggle("selected", item.id === selectedId);
      element.addEventListener("pointerdown", (event) => {
        if (event.target !== element) return;
        selectElement(item.id);
        drag = {
          id: item.id,
          pointerX: event.clientX,
          pointerY: event.clientY,
          startX: item.x,
          startY: item.y,
        };
        element.setPointerCapture(event.pointerId);
      });
      element.addEventListener("pointermove", (event) => {
        if (!drag || drag.id !== item.id || !(event.buttons & 1)) return;
        const maxX = Math.max(0, stage.clientWidth - element.offsetWidth);
        const maxY = Math.max(0, stage.clientHeight - element.offsetHeight);
        item.x = Math.min(maxX, Math.max(0, drag.startX + event.clientX - drag.pointerX));
        item.y = Math.min(maxY, Math.max(0, drag.startY + event.clientY - drag.pointerY));
        element.style.left = `${item.x}px`;
        element.style.top = `${item.y}px`;
      });
      element.addEventListener("pointerup", () => {
        drag = null;
        persist();
      });
      element.addEventListener("pointercancel", () => {
        drag = null;
      });
      stage.append(element);
      resizeObserver.observe(element);
    }
    if (selectedId && !elements.some((item) => item.id === selectedId)) selectedId = null;
  }

  document.querySelector("#ui-add").addEventListener("click", () => {
    const type = document.querySelector("#ui-type").value;
    const label = document.querySelector("#ui-label").value.trim() || "New element";
    const color = document.querySelector("#ui-color").value;
    elements.push({
      id: crypto.randomUUID(),
      type,
      label,
      color,
      x: 18 + (elements.length % 5) * 18,
      y: 20 + (elements.length % 4) * 16,
      width: type === "shape" ? 72 : 116,
      height: type === "shape" ? 58 : 40,
    });
    selectedId = elements.at(-1).id;
    render();
    selectElement(selectedId);
  });

  document.querySelector("#ui-label").addEventListener("input", (event) => {
    const selected = elements.find((item) => item.id === selectedId);
    if (!selected) return;
    selected.label = event.target.value;
    const element = stage.querySelector(`[data-id="${CSS.escape(selectedId)}"]`);
    if (element) element.textContent = selected.label;
  });
  document.querySelector("#ui-color").addEventListener("input", (event) => {
    const selected = elements.find((item) => item.id === selectedId);
    if (!selected) return;
    selected.color = event.target.value;
    const element = stage.querySelector(`[data-id="${CSS.escape(selectedId)}"]`);
    if (!element) return;
    element.style.backgroundColor = selected.type === "text" ? "transparent" : selected.color;
    element.style.color = selected.type === "text" ? selected.color : "#131713";
  });
  stage.addEventListener("pointerdown", (event) => {
    if (event.target === stage) selectElement(null);
  });
  document.querySelector("#ui-save").addEventListener("click", () => {
    persist();
    setStatus("ui-status", "Draft saved in this browser.");
  });
  document.querySelector("#ui-download").addEventListener("click", () => {
    downloadJson("pispud-ui-design.json", { elements });
    setStatus("ui-status", "Design downloaded.");
  });
  document.querySelector("#ui-delete").addEventListener("click", () => {
    const index = elements.findIndex((item) => item.id === selectedId);
    if (index < 0) return setStatus("ui-status", "Select an element to delete.", true);
    elements.splice(index, 1);
    selectedId = null;
    render();
    persist();
    setStatus("ui-status", "Element deleted.");
  });

  render();
}

function initCaseDesigner() {
  const shape = document.querySelector("#case-shape");
  const config = {
    type: document.querySelector("#case-type"),
    color: document.querySelector("#case-color"),
    width: document.querySelector("#case-width"),
    height: document.querySelector("#case-height"),
  };
  const saved = getSaved(storageKeys.case, null);
  if (saved) {
    for (const key of Object.keys(config)) {
      if (saved[key] !== undefined) config[key].value = saved[key];
    }
  }
  const current = () => Object.fromEntries(
    Object.entries(config).map(([key, input]) => [key, key === "width" || key === "height" ? Number(input.value) : input.value]),
  );
  const update = () => {
    const design = current();
    shape.className = `case-shape ${design.type}`;
    shape.style.backgroundColor = design.color;
    const width = Math.max(20, Math.min(300, design.width)) * 1.15;
    const height = Math.max(20, Math.min(300, design.height)) * 1.15;
    shape.style.width = `${design.type === "circle" ? Math.min(width, height) : width}px`;
    shape.style.height = `${design.type === "circle" ? Math.min(width, height) : height}px`;
  };
  Object.values(config).forEach((input) => input.addEventListener("input", update));
  document.querySelector("#case-save").addEventListener("click", () => {
    localStorage.setItem(storageKeys.case, JSON.stringify(current()));
    setStatus("case-status", "Case draft saved in this browser.");
  });
  document.querySelector("#case-download").addEventListener("click", () => {
    downloadJson("pispud-case-design.json", current());
    setStatus("case-status", "Case design downloaded.");
  });
  update();
}

function initBrowserBuilder() {
  const shortcuts = getSaved(storageKeys.browser, {
    color: "#f0a768",
    layout: "grid",
    links: [],
  });
  const colorInput = document.querySelector("#browser-color");
  const layoutInput = document.querySelector("#browser-layout");
  const preview = document.querySelector("#browser-preview");
  const list = document.querySelector("#shortcut-list");

  function render() {
    colorInput.value = shortcuts.color;
    layoutInput.value = shortcuts.layout;
    preview.style.setProperty("--browser-accent", shortcuts.color);
    preview.classList.toggle("browser-compact", shortcuts.layout === "compact");
    list.replaceChildren();
    shortcuts.links.forEach((shortcut, index) => {
      const item = document.createElement("div");
      item.className = "shortcut-entry";
      const open = document.createElement("a");
      open.className = "shortcut-item";
      open.href = shortcut.url;
      open.target = "_blank";
      open.rel = "noopener noreferrer";
      const icon = document.createElement("span");
      icon.textContent = shortcut.label.slice(0, 1).toUpperCase();
      open.append(icon, document.createTextNode(shortcut.label));
      const remove = document.createElement("button");
      remove.className = "shortcut-remove";
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remove ${shortcut.label}`);
      remove.addEventListener("click", () => {
        shortcuts.links.splice(index, 1);
        render();
      });
      item.append(open, remove);
      list.append(item);
    });
  }

  colorInput.addEventListener("input", () => {
    shortcuts.color = colorInput.value;
    render();
  });
  layoutInput.addEventListener("change", () => {
    shortcuts.layout = layoutInput.value;
    render();
  });
  document.querySelector("#shortcut-add").addEventListener("click", () => {
    const label = document.querySelector("#shortcut-label").value.trim();
    const rawUrl = document.querySelector("#shortcut-url").value.trim();
    let url;
    try {
      url = new URL(rawUrl);
    } catch {
      return setStatus("browser-status", "Enter a valid HTTPS shortcut URL.", true);
    }
    if (!label || url.protocol !== "https:") {
      return setStatus("browser-status", "Enter a name and a valid HTTPS shortcut URL.", true);
    }
    shortcuts.links.push({ label: label.slice(0, 24), url: url.href });
    document.querySelector("#shortcut-label").value = "";
    document.querySelector("#shortcut-url").value = "";
    render();
    setStatus("browser-status", "Shortcut added to preview.");
  });
  document.querySelector("#browser-save").addEventListener("click", () => {
    localStorage.setItem(storageKeys.browser, JSON.stringify(shortcuts));
    setStatus("browser-status", "Browser draft saved in this browser.");
  });
  document.querySelector("#browser-download").addEventListener("click", () => {
    downloadJson("pispud-browser-design.json", shortcuts);
    setStatus("browser-status", "Browser design downloaded.");
  });
  render();
}

function initUpdater() {
  const list = document.querySelector("#release-list");
  let releases = [];

  function render() {
    list.replaceChildren();
    for (const release of releases) {
      const item = document.createElement("div");
      item.className = "release-item";
      const title = document.createElement("strong");
      title.textContent = `${release.product} ${release.version}`;
      item.append(title, document.createTextNode(` · ${release.notes || "No release notes."} `));
      if (release.url) {
        const link = document.createElement("a");
        link.href = release.url;
        link.textContent = "Download";
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        item.append(link);
      }
      list.append(item);
    }
  }

  apiRequest("./api/updates")
    .then((result) => {
      releases = result;
      render();
    })
    .catch((error) => setStatus("release-status", error.message, true));

  document.querySelector("#release-publish").addEventListener("click", async () => {
    const release = {
      product: document.querySelector("#release-product").value,
      version: document.querySelector("#release-version").value.trim(),
      url: document.querySelector("#release-url").value.trim(),
      notes: document.querySelector("#release-notes").value.trim(),
    };
    if (!release.version) return setStatus("release-status", "Enter a release version.", true);
    try {
      const result = await apiRequest("./api/updates", {
        method: "POST",
        body: JSON.stringify(release),
      });
      releases = result.releases;
      render();
      setStatus("release-status", "Release information published.");
    } catch (error) {
      setStatus("release-status", error.message, true);
    }
  });
}

const defaultDocs = {
  title: "Documentation",
  intro: "A straightforward guide to getting started with PiSpud OS.",
  installIntro:
    "The current Imager image is a design preview. Use these steps to prepare your setup; a bootable PiSpud OS release will be announced here when it's ready.",
  steps: [
    "Gather your gear|You'll need a Raspberry Pi 5, a compatible power supply, and a microSD card or other supported storage.",
    "Check release availability|Confirm that a bootable PiSpud OS image has been published before writing an image to your device.",
    "Choose your image|When a release is available, download the official image and verify its version and any published checksums.",
    "Write and boot|Use a trusted imaging tool to write the release image to your storage, insert it into the Pi, and power it on.",
  ],
};

function initDocsManager() {
  const title = document.querySelector("#docs-edit-title");
  const intro = document.querySelector("#docs-edit-intro");
  const installIntro = document.querySelector("#docs-edit-install-intro");
  const steps = document.querySelector("#docs-edit-steps");

  function fill(data) {
    title.value = data.title;
    intro.value = data.intro;
    installIntro.value = data.installIntro;
    steps.value = data.steps.map((step) => step.split("|", 2)[0] + "|" + (step.split("|", 2)[1] || "")).join("\n");
  }
  function collect() {
    return {
      title: title.value.trim(),
      intro: intro.value.trim(),
      installIntro: installIntro.value.trim(),
      steps: steps.value.split("\n").map((step) => step.trim()).filter(Boolean),
    };
  }

  apiRequest("./api/docs")
    .then(fill)
    .catch((error) => {
      fill(defaultDocs);
      setStatus("docs-status", error.message, true);
    });

  document.querySelector("#docs-save").addEventListener("click", async () => {
    const data = collect();
    if (!data.title || data.steps.length === 0 || data.steps.some((step) => !step.includes("|"))) {
      return setStatus("docs-status", "Add a title and at least one step in “heading|description” format.", true);
    }
    try {
      await apiRequest("./api/docs", { method: "POST", body: JSON.stringify(data) });
      setStatus("docs-status", "Documentation published for all visitors.");
    } catch (error) {
      setStatus("docs-status", error.message, true);
    }
  });

  document.querySelector("#docs-reset").addEventListener("click", async () => {
    if (!window.confirm("Delete the custom documentation and restore the default guide for everyone?")) return;
    try {
      await apiRequest("./api/docs", { method: "DELETE" });
      fill(defaultDocs);
      setStatus("docs-status", "Custom content deleted; the default guide is restored.");
    } catch (error) {
      setStatus("docs-status", error.message, true);
    }
  });
}

document.querySelector("#logout-button").addEventListener("click", async () => {
  try {
    await apiRequest("./os-panel.html", { method: "DELETE" });
    location.reload();
  } catch (error) {
    setStatus("docs-status", error.message, true);
  }
});

initUiDesigner();
initCaseDesigner();
initBrowserBuilder();
initUpdater();
initDocsManager();
