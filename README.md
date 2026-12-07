# PiSpud OS

A custom Linux-based operating system project for Raspberry Pi 5 (ARM64).

## Website preview

The website includes the PiSpud OS home page, documentation, and desktop
preview. The included Imager and desktop PNGs are visual references only; no
bootable OS or Imager application is available yet.

For a quick preview of the public pages, start a local static server:

```sh
python3 -m http.server 5173
```

Then open <http://localhost:5173>. Stop the server with `Ctrl+C`. This static
server does not run the Cloudflare Functions that protect the OS Panel and
full-screen design tools or provide published documentation and release data.
Do not use it to expose the private workspace; deploy the site to Cloudflare
Pages to enable those protections.

The supplied `Pispud-imager.png`, `Pispud-os-browser.png`, and
`Pispud-os-settings.png` are references for separate application milestones.
