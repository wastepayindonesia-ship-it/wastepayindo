#!/usr/bin/env python3
"""Offline publication triage of a committed tree and ALL reachable history.
No checkout, network, filenames or matched values in output. Findings block;
no findings is not proof that source, images or configuration are PII-free.
"""
import argparse
from collections import Counter
from functools import lru_cache
import json
import re
import subprocess
import sys


def git(*args):
    return subprocess.check_output(['git', '--no-replace-objects', *args], stderr=subprocess.DEVNULL)


PATH = re.compile(rb'(?:^|/)(?:data|scratch|backups?|\.private-media|\.pgtest|uploads|marketplace-images|\.vercel|\.claude)(?:/|$)|(?:^|/)\.env(?:$|\.(?!example$|staging\.example$))|\.(?:db(?:-\w+)?|sqlite\d*|sql\.(?:gz|zst)|dump|bak|csv|vcf|xlsx?|pem|p12|pfx|jks|keystore|zip|tar|tgz|gz|apk)$', re.I)
PATTERNS = {
    'token_or_key': re.compile(rb'-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|(?:gh[pousr]_|sb_secret_)[\w-]{20,}|AKIA[A-Z0-9]{16}|eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{10,}'),
    'credential_uri': re.compile(rb'(?i)(?:postgres(?:ql)?|mysql|rediss?)://[^\s/:@]+:[^\s@/]+@'),
    'contact_candidate': re.compile(rb'(?<!\d)(?:\+?628|08)\d{8,12}(?!\d)|[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}'),
}
LIMIT = 2 * 1024 * 1024


def audit(ref, tip_only):
    head = git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').strip().decode('ascii')
    if not tip_only and git('rev-parse', '--is-shallow-repository').strip() != b'false':
        raise ValueError('incomplete ancestry')
    trees = set(git('log', '-1' if tip_only else '--full-history', '--format=%T', head).splitlines())
    counts = Counter()
    seen = set()

    @lru_cache(maxsize=None)
    def content(oid, size):
        if size > LIMIT:
            return ['large_review']
        blob = git('cat-file', 'blob', oid)
        if b'\0' in blob:
            return ['binary_review']
        return [k for k, pat in PATTERNS.items() if pat.search(blob)]

    for tree in trees:
        for entry in git('ls-tree', '-rlz', tree).split(b'\0'):
            if not entry:
                continue
            meta, path = entry.split(b'\t', 1)
            mode, _, oid, size = meta.split()
            identity = (path, mode, oid)
            if identity in seen:
                continue
            seen.add(identity)
            if PATH.search(path):
                counts['restricted_path'] += 1  # do not open known sensitive artifacts
            elif mode not in (b'100644', b'100755'):
                counts['non_regular'] += 1
            else:
                counts.update(content(oid, int(size)))
    return {'head': head, 'trees': len(trees), 'path_versions': len(seen), 'findings': dict(sorted(counts.items()))}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ref', nargs='?', default='HEAD')
    parser.add_argument('--tip-only', action='store_true', help='diagnostic only; excludes history')
    args = parser.parse_args()
    try:
        report = audit(args.ref, args.tip_only)
    except (ValueError, OSError, subprocess.SubprocessError):
        sys.exit('Audit incomplete; publication blocked')
    print(json.dumps(report))
    sys.exit(int(bool(report['findings'])))
