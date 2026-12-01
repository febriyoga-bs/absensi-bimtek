"""Read-only heuristic audit. Output locations/categories only, never matching values.

Scans every blob reachable from local refs (not unreachable objects or remote-only
refs). Expands ZIP/XLSX members. Compressed PDFs/images need separate private
review. Findings are candidates, not proof that credentials are still active.
"""
import argparse
import io
import json
from pathlib import Path
import re
import subprocess
import zipfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
repo = Path(__file__).resolve().parents[1]
def git(*parts):
    return subprocess.check_output(['git', *parts], cwd=repo)

patterns = {
    'private-key': rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',
    'provider-token': rb'(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,}|AKIA[A-Z0-9]{16}|sk-[A-Za-z0-9_-]{32,})',
    'credential-in-uri': rb'(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?)://[^\s:/]+:[^\s@]+@',
    'literal-password-candidate': rb'''(?:password|kata sandi|password akun baru)[\s_\w]{0,25}[:=]\s*["']?[A-Za-z0-9!@#$%^&*_.-]{8,}''',
    'personal-contact-candidate': rb'(?:\+62|08)[0-9 ()-]{8,16}',
    'identity-number-candidate': rb'(?<!\d)\d{16}(?!\d)',
}
patterns = {k: re.compile(v, re.I) for k, v in patterns.items()}
findings, opaque = [], []
def scan(blob, path, raw, member=None):
    if raw.startswith(b'PK\x03\x04'):
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                for entry in archive.infolist():
                    if entry.is_dir(): continue
                    if entry.file_size > 20_000_000:
                        opaque.append({'blob': blob, 'path': path, 'reason': 'large-archive-member'})
                        continue
                    # Do not publish member names: they can include participant data.
                    scan(blob, path, archive.read(entry), 'archive-member')
            return
        except (zipfile.BadZipFile, RuntimeError):
            opaque.append({'blob': blob, 'path': path, 'reason': 'unreadable-archive'})
    if raw.startswith(b'%PDF') or raw.startswith(b'\x89PNG') or raw.startswith(b'\xff\xd8'):
        opaque.append({'blob': blob, 'path': path, 'reason': 'pdf-or-image-private-review-needed'})
    for category, regex in patterns.items():
        matches = list(regex.finditer(raw))
        if matches:
            findings.append({'blob': blob, 'path': path, 'category': category,
                             'count': len(matches), 'archive': bool(member)})

objects = git('rev-list', '--objects', '--all').decode('utf8').splitlines()
proc = subprocess.Popen(['git', 'cat-file', '--batch'], cwd=repo,
                        stdin=subprocess.PIPE, stdout=subprocess.PIPE)
blobs = 0
for obj in objects:
    sha, _, path = obj.partition(' ')
    proc.stdin.write((sha+'\n').encode()); proc.stdin.flush()
    header = proc.stdout.readline().split()
    size = int(header[2]); raw = proc.stdout.read(size); proc.stdout.read(1)
    if header[1] != b'blob': continue
    blobs += 1
    scan(sha, path, raw)
proc.stdin.close(); proc.wait()
report = {
    'head': git('rev-parse', 'HEAD').decode().strip(),
    'commits': int(git('rev-list', '--all', '--count')),
    'blobs': blobs, 'findings': findings, 'opaque': opaque,
    'limits': 'Heuristics only; no live credential validation, OCR or compressed PDF extraction; excludes unreachable and remote-only refs. No matching values are included.',
}
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(report, indent=2), encoding='utf8')
print(json.dumps({'commits': report['commits'], 'blobs': blobs,
                  'finding_locations': len(findings), 'opaque_objects': len(opaque)}))
