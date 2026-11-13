import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

const entries = [
  "assets",
  "index.html",
  "rsvp.html",
  "registry.html",
  "gallery.html",
  "wedding-party.html",
  "admin.html",
  "guest-info.html",
  "upload.html",
  "favicon.ico",
  "icon.svg",
  "_routes.json",
];

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

for (const entry of entries) {
  cpSync(join(root, entry), join(dist, entry), {
    recursive: true,
    // Keep camera originals in source; serve their lightweight web versions.
    filter: (source) => !(dirname(source) === join(root, "assets/img") &&
      source.endsWith(".JPEG") && existsSync(join(root, "assets/img/optimized", basename(source, ".JPEG") + "-1440.webp"))),
  });
}
