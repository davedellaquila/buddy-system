#!/usr/bin/env python3
"""Build the public bundle for Firebase Hosting from the allowlist ONLY.

Lockdown model (Dave, 2026-12-23): buddy-generated pages are private by
default. The public bundle is assembled exclusively from:

  1. Buddy homepages whose registry record in buddies.json carries
     "public": true  (absence of the flag = never published), and
  2. The explicit paths listed in public-surfaces.json (non-buddy
     surfaces and the shared files they load).

Nothing else is copied — the bundle is built by inclusion, never by
copying the tree and subtracting. Run from the repo root:

    python3 tools/build-public-bundle.py [output-dir]   (default: public-bundle)

Exits non-zero if an allowlisted path is missing or if anything outside
the allowlist lands in the bundle.
"""
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "public-bundle")


def fail(msg):
    print(f"build-public-bundle: ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def main():
    with open(os.path.join(ROOT, "buddies.json"), encoding="utf-8") as f:
        registry = json.load(f)["buddies"]
    with open(os.path.join(ROOT, "public-surfaces.json"), encoding="utf-8") as f:
        manifest = json.load(f)

    include = []  # (relative path, why)
    for b in registry:
        if b.get("public") is True:
            include.append((b["id"], f"registry public:true ({b['id']})"))
    for s in manifest["surfaces"]:
        include.append((s["path"], s["why"]))

    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)

    copied = []
    for rel, why in include:
        src = os.path.join(ROOT, rel)
        if not os.path.exists(src):
            fail(f"allowlisted path missing from the tree: {rel} ({why})")
        dst = os.path.join(OUT, rel)
        if os.path.isdir(src):
            shutil.copytree(src, dst)
            for dirpath, _dirs, files in os.walk(dst):
                for name in files:
                    copied.append(os.path.relpath(os.path.join(dirpath, name), OUT))
        else:
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(src, dst)
            copied.append(rel)

    # Root index: generated from the manifest so the Hosting root is a
    # factual list of the public surfaces, nothing more.
    links = []
    for rel, _why in include:
        if os.path.isdir(os.path.join(ROOT, rel)):
            links.append(f'<li><a href="/{rel}/">{rel}</a></li>')
    index = (
        "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n"
        "<title>Buddy System — public pages</title>\n</head>\n<body>\n"
        "<h1>Public pages</h1>\n"
        "<p>These are the deliberately public pages of the Buddy System. "
        "Everything else in the system is private.</p>\n<ul>\n"
        + "\n".join(links)
        + "\n</ul>\n</body>\n</html>\n"
    )
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f:
        f.write(index)
    copied.append("index.html")

    # Assertion: nothing outside the allowlist is in the bundle.
    allowed_top = {rel.split("/")[0] for rel, _ in include} | {"index.html"}
    for dirpath, _dirs, files in os.walk(OUT):
        for name in files:
            rel = os.path.relpath(os.path.join(dirpath, name), OUT)
            if rel.split("/")[0] not in allowed_top:
                fail(f"non-allowlisted file in bundle: {rel}")
            if rel not in copied and rel != "index.html":
                fail(f"unexpected file in bundle: {rel}")

    print(f"build-public-bundle: {len(copied)} files from "
          f"{len(include)} allowlisted paths -> {OUT}")
    for rel in sorted(copied):
        print(f"  {rel}")


if __name__ == "__main__":
    main()
