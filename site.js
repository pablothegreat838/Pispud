const defaultDocumentation = {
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

async function loadDocumentation() {
  const title = document.querySelector("#docs-title");
  if (!title) return;

  try {
    const response = await fetch("./api/docs");
    if (!response.ok) return;
    const docs = { ...defaultDocumentation, ...(await response.json()) };
    title.textContent = docs.title;
    document.querySelector("#docs-intro").textContent = docs.intro;
    document.querySelector("#install-intro").textContent = docs.installIntro;
    const list = document.querySelector("#install-steps");
    list.replaceChildren();
    docs.steps.forEach((step, index) => {
      const [heading, description] = step.split("|", 2);
      const item = document.createElement("li");
      const number = document.createElement("span");
      const body = document.createElement("div");
      const headingElement = document.createElement("h3");
      const paragraph = document.createElement("p");
      number.textContent = String(index + 1).padStart(2, "0");
      headingElement.textContent = heading;
      paragraph.textContent = description || "";
      body.append(headingElement, paragraph);
      item.append(number, body);
      list.append(item);
    });
  } catch (error) {
    console.error("Could not load the latest documentation.", error);
  }
}

loadDocumentation();
