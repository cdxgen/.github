#!/usr/bin/env python3
"""Fetch and verify the corpus listed in plugins-memory-safety.corpus.json.

    plugins-memory-safety-corpus.py fetch  <root> [name...]
    plugins-memory-safety-corpus.py verify <root> [name...]

fetch clones each real project at its pinned commit into <root>/<name> and then
verifies it. Items stored in cdxgen-plugins-bin are read from a clone of that
repository at <root>/cdxgen-plugins-bin, which fetch creates as well.

The digest of an item is the SHA-256 of a listing with one line per file,
"<sha256 of the content>  <path>\\n", sorted by the bytes of the path. The files
are the blobs git records at the pinned commit, below the item's folder when it
has one, so the checkout, line endings and untracked files have no effect.
Submodules are left out, and a symbolic link counts as a file that holds its
target. sizeBytes is the sum of the blob sizes.
"""

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

MANIFEST = Path(__file__).with_name("plugins-memory-safety.corpus.json")
SOURCE = re.compile(
    r"(?P<url>https://github\.com/[\w.-]+/(?P<repo>[\w.-]+)) "
    r"at commit (?P<commit>[0-9a-f]{40})(?:, folder (?P<folder>[\w./-]+))?"
)


def git(repo, *args, stdin=None):
    return subprocess.run(
        ["git", "-C", str(repo), *args], input=stdin, stdout=subprocess.PIPE, check=True
    ).stdout


def locate(root, item):
    match = SOURCE.fullmatch(item["source"])
    if not match:
        raise ValueError(f"{item['name']}: cannot read the source {item['source']!r}")
    folder = match["folder"] or ""
    path = root / (match["repo"] if folder else item["name"])
    return path, match["url"], match["commit"], folder


def fetch(path, url, commit):
    if not (path / ".git").exists():
        path.mkdir(parents=True, exist_ok=True)
        git(path, "init", "--quiet")
    git(path, "fetch", "--quiet", "--depth", "1", f"{url}.git", commit)
    git(path, "checkout", "--quiet", "--detach", commit)


def digest(path, commit, folder):
    args = ["ls-tree", "-r", "-z", commit]
    if folder:
        args += ["--", f"{folder}/"]
    entries = []
    for line in git(path, *args).split(b"\0"):
        if line:
            meta, name = line.split(b"\t", 1)
            _, kind, blob = meta.split()
            if kind == b"blob":
                entries.append((name[len(folder) + 1 if folder else 0 :], blob))
    if not entries:
        raise ValueError(f"no files at {commit} in {path}")
    entries.sort()
    data = git(path, "cat-file", "--batch", stdin=b"".join(b + b"\n" for _, b in entries))
    listing, total, offset = hashlib.sha256(), 0, 0
    for name, _ in entries:
        end = data.index(b"\n", offset)
        size = int(data[offset:end].split()[2])
        content = data[end + 1 : end + 1 + size]
        listing.update(hashlib.sha256(content).hexdigest().encode() + b"  " + name + b"\n")
        total += size
        offset = end + 1 + size + 1
    return listing.hexdigest(), total


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ("fetch", "verify"):
        sys.exit(__doc__)
    command, root, names = sys.argv[1], Path(sys.argv[2]).expanduser(), sys.argv[3:]
    items = json.loads(MANIFEST.read_text(encoding="utf-8"))["items"]
    unknown = set(names) - {item["name"] for item in items}
    if unknown:
        sys.exit(f"not in the manifest: {', '.join(sorted(unknown))}")
    failed = False
    for item in items:
        if names and item["name"] not in names:
            continue
        try:
            path, url, commit, folder = locate(root, item)
            if command == "fetch":
                fetch(path, url, commit)
            found = digest(path, commit, folder)
        except (ValueError, OSError, subprocess.CalledProcessError) as error:
            print(f"FAILED {item['name']}: {error}")
            failed = True
            continue
        if found == (item["sha256"], item["sizeBytes"]):
            print(f"ok {item['name']}")
        else:
            print(f"MISMATCH {item['name']}: sha256 {found[0]}, sizeBytes {found[1]}")
            failed = True
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
