#!/usr/bin/env python3
"""Build the private bundle: the whole Buddy System site, behind the lock.

Lockdown model (Dave, 2026-12-23): buddy-generated pages are private by
default; only the allowlisted public surfaces publish openly (see
build-public-bundle.py). Everything else — the dashboard, every buddy
homepage, the data files the pages load — is served ONLY by the
privateServe function on buddy-server-40a5a, out of a non-public Cloud
Storage bucket, after a Firebase Auth session check. This builder
assembles the exact tree that function serves:

  * It copies the repo tree as the site exists today, excluding only
    repo plumbing (.git, .github) and the bundle output directories
    themselves. The private bundle is the site, behind a lock — same
    layout, same relative links.
  * It sweeps absolute references to the old public origin
    (https://davedellaquila.github.io/buddy-system) to the private
    origin inside the bundle ONLY, so baked pages, generators' output
    and data files point at the private host once served from there.
    The repo sources are untouched: GitHub Pages keeps serving the
    fleet unchanged until the Phase 3 cutover.
  * It fails loudly if any swept file still references the old origin
    afterwards — a bundle that quietly links back out to the public
    site would leak the very thing the lockdown closes.

Run from the repo root:

    python3 tools/build-private-bundle.py [output-dir] [private-origin]
        default output: private-bundle
        default origin: https://buddy-private.web.app
"""
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "private-bundle")
ORIGIN = sys.argv[2] if len(sys.argv) > 2 else "https://buddy-private.web.app"
OLD_ORIGIN = "https://davedellaquila.github.io/buddy-system"

EXCLUDE_DIRS = {".git", ".github", "public-bundle", "private-bundle"}
TEXT_EXTS = {
    ".html", ".htm", ".js", ".mjs", ".json", ".css", ".txt", ".md",
    ".xml", ".svg", ".csv",
}


def fail(msg):
    print(f"build-private-bundle: ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def main():
    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)

    copied = 0
    total_bytes = 0
    swept_files = 0
    swept_hits = 0
    leaks = []

    for dirpath, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
        for name in files:
            src = os.path.join(dirpath, name)
            rel = os.path.relpath(src, ROOT)
            dst = os.path.join(OUT, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            ext = os.path.splitext(name)[1].lower()
            if ext in TEXT_EXTS:
                with open(src, "rb") as f:
                    raw = f.read()
                try:
                    text = raw.decode("utf-8")
                except UnicodeDecodeError:
                    shutil.copy2(src, dst)
                    copied += 1
                    total_bytes += len(raw)
                    continue
                hits = text.count(OLD_ORIGIN)
                if hits:
                    text = text.replace(OLD_ORIGIN, ORIGIN)
                    swept_files += 1
                    swept_hits += hits
                if OLD_ORIGIN in text:
                    leaks.append(rel)
                with open(dst, "w", encoding="utf-8") as f:
                    f.write(text)
                total_bytes += len(text.encode("utf-8"))
            else:
                shutil.copy2(src, dst)
                total_bytes += os.path.getsize(dst)
            copied += 1

    if leaks:
        fail("bundle still references the public origin after the sweep: "
             + ", ".join(sorted(leaks)[:10]))

    print(f"build-private-bundle: {copied} files, "
          f"{total_bytes / 1e6:.1f} MB, swept {swept_hits} public-origin "
          f"references in {swept_files} files -> {OUT}")


if __name__ == "__main__":
    main()
