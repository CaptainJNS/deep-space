#!/usr/bin/env python3
"""Downloads the source recordings named in samples.json into .studioigor/samples-raw/.

Only the listed files are taken, each from a pinned commit, and checked against samples.lock.json.
A file that is already there with the right checksum is not downloaded again.
`--lock` adds the checksums of files that are new in samples.json.
"""
import hashlib
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE.parent / '.studioigor' / 'samples-raw'
LOCK = HERE / 'samples.lock.json'
LIMIT = 500 * 10**6  # bytes of all sources together


def wanted(spec):
    """(repo key, path inside the repository) of every file of samples.json."""
    out = [(repo, path) for repo, path in spec['licenses']]
    for inst in spec['instruments'].values():
        for part in (inst, inst.get('under')):
            if part:
                out += [(inst['repo'], f"{part['dir']}/{part['files'].replace('{}', n)}") for n in part['notes'].split()]
    return list(dict.fromkeys(out))


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def main():
    spec = json.loads((HERE / 'samples.json').read_text())
    lock = json.loads(LOCK.read_text()) if LOCK.exists() else {}
    locking = '--lock' in sys.argv
    total = fetched = 0
    for repo, path in wanted(spec):
        src = spec['repos'][repo]
        key = f"{repo}@{src['commit']}/{path}"
        known = lock.get(key)
        if known is None and not locking:
            sys.exit(f'no checksum for {path}: run fetch-samples.py --lock')
        target = RAW / repo / path
        data = target.read_bytes() if target.exists() else None
        if data is None or (known and sha256(data) != known['sha256']):
            url = f"https://raw.githubusercontent.com/{src['repo']}/{src['commit']}/{urllib.parse.quote(path)}"
            with urllib.request.urlopen(url, timeout=120) as r:
                data = r.read()
            if known and sha256(data) != known['sha256']:
                sys.exit(f'checksum of {path} does not match')
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            fetched += 1
        lock[key] = {'sha256': sha256(data), 'size': len(data)}
        total += len(data)
        if total > LIMIT:
            sys.exit('over the download limit of 500 MB')
    if locking:
        LOCK.write_text(json.dumps(lock, indent=1, sort_keys=True) + '\n')
    print(f'{len(wanted(spec))} files, {total / 1e6:.1f} MB, downloaded now: {fetched}')


if __name__ == '__main__':
    main()
