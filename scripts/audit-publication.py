#!/usr/bin/env python3
"""Offline publication triage of a committed tree and ALL reachable history.
No checkout, network, filenames or matched values in output. Findings block;
no findings is not proof that source, images or configuration are PII-free.
"""
import argparse
from collections import Counter
from functools import lru_cache
import json
import hashlib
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
# Public, SIL-OFL font bytes verified from fonts.gstatic.com; not a generic
# binary exception. Provenance and licences ship beside the immutable assets.
PUBLIC_FONTS = {
    b'src/app/fonts/inter-latin.woff2': '7607354f1c7c3affaa83d5efbc70b35528d5f4a9d2976f5537c21a5ffc9caa90',
    b'src/app/fonts/jetbrains-mono-latin.woff2': '18be452724bfdc236c074ca94a249a7f41a86752c7d04ab258ce9ed5651f6a7e',
    b'src/app/fonts/urbanist-latin.woff2': '7981ef90c246352c7c217081b8d9337b9c95e9d17ae126bf56b0d3753d1e5ffb',
}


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

    reviewed_contacts = set()
    reviewed_fonts = set()
    for tree in trees:
        # Only contact candidates may be reviewed, never keys, credential URIs,
        # restricted paths, symlinks or binaries. Bind review to exact blob bytes.
        try:
            manifest = json.loads(git('show', tree.decode() + ':scripts/publication-contact-review.json'))
        except subprocess.SubprocessError:
            manifest = {'version': 1, 'entries': []}
        if manifest.get('version') != 1 or not isinstance(manifest.get('entries'), list):
            raise ValueError('invalid contact review manifest')
        allowed = set()
        for review in manifest['entries']:
            digest = review.get('sha256', '')
            if not re.fullmatch('[0-9a-f]{64}', digest) or review.get('category') not in ('public-business-ui-and-examples', 'dependency-license-contact'):
                raise ValueError('invalid contact review entry')
            allowed.add(digest)
        for entry in git('ls-tree', '-rlz', tree).split(b'\0'):
            if not entry:
                continue
            meta, path = entry.split(b'\t', 1)
            mode, _, oid, size = meta.split()
            identity = (path, mode, oid, frozenset(allowed))
            if identity in seen:
                continue
            seen.add(identity)
            # This exact reviewed source is a deny-only legacy HTTP route,
            # not an upload directory or data artifact. No general path waiver.
            denial_route = path == b'src/app/uploads/[...path]/route.ts' and mode == b'100644' and int(size) < 4096 and hashlib.sha256(git('cat-file', 'blob', oid)).hexdigest() == '9edab7798048e287f7968ef6dfe9e499d53f7d8fe091468e429327bb7b266769'
            if PATH.search(path) and not denial_route:
                counts['restricted_path'] += 1  # do not open known sensitive artifacts
            elif mode not in (b'100644', b'100755'):
                counts['non_regular'] += 1
            else:
                if path in PUBLIC_FONTS:
                    font = git('cat-file', 'blob', oid)
                    if font.startswith(b'wOF2') and hashlib.sha256(font).hexdigest() == PUBLIC_FONTS[path]:
                        reviewed_fonts.add(oid)
                        findings = []
                    else:
                        findings = ['font_review']
                else:
                    findings = content(oid, int(size))
                if 'contact_candidate' in findings and hashlib.sha256(git('cat-file', 'blob', oid)).hexdigest() in allowed:
                    reviewed_contacts.add(oid)
                    findings = [f for f in findings if f != 'contact_candidate']
                counts.update(findings)
    return {'head': head, 'trees': len(trees), 'path_versions': len({item[:3] for item in seen}), 'reviewed_contact_blobs': len(reviewed_contacts), 'reviewed_public_font_blobs': len(reviewed_fonts), 'findings': dict(sorted(counts.items()))}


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
