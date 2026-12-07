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
    steps.value = data.steps
      .map((step) => {
        const [heading, description = ""] = step.split("|", 2);
        return `${heading}|${description}`;
      })
      .join("\n");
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

initUpdater();
initDocsManager();
