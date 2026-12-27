"""Build one deterministic package: code, compendiums, languages, seals and notices."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import tempfile
import zipfile
from validate_locales import load_locales

ROOT = Path(__file__).resolve().parents[1]
SYSTEM_ID = 'gravewright.old-dragon-2'
FOLDERS = {'assets', 'compendiums'}
SUFFIXES = {'.js', '.json', '.css', '.md', '.txt', '.svg', '.webp', '.woff2'}
# Notes for whoever maintains the importer; the table never reads them.
LEFT_OUT = {'compendiums/REVIEW.json'}
ROOT_FILES = {'manifest.json', 'system.json', 'LICENSE.md', 'NOTICE.md', 'README.md', 'README.pt-BR.md'}
read = lambda path: json.loads(path.read_text(encoding='utf-8-sig'))


def checked(path, root):
    for candidate in (path, *path.parents):
        if candidate == root:
            break
        if candidate.is_symlink() or candidate.is_junction():
            raise ValueError(f'Package files cannot be links: {path.relative_to(root)}')
    if not path.resolve().is_relative_to(root.resolve()) or not path.is_file():
        raise ValueError(f'Package file is missing or outside its source: {path}')
    return path


def browser_files(root=ROOT):
    selected = []
    for path in root.iterdir():
        if path.name in FOLDERS:
            selected.extend(p for p in path.rglob('*') if p.is_file())
        elif path.is_file() and (path.suffix in {'.js', '.css'} or path.name in ROOT_FILES):
            selected.append(path)
    return {p.relative_to(root).as_posix(): checked(p, root) for p in sorted(selected)
            if p.suffix in SUFFIXES and p.relative_to(root).as_posix() not in LEFT_OUT and not any(part.startswith('.') for part in p.relative_to(root).parts)}


def write_archive(target, files, stamp):
    if not files or len({name.casefold() for name in files}) != len(files):
        raise ValueError('Empty package or duplicate paths')
    descriptor, temporary_name = tempfile.mkstemp(prefix='.package-', suffix='.zip', dir=target.parent)
    os.close(descriptor)
    temporary = Path(temporary_name)
    try:
        with zipfile.ZipFile(temporary, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for name, path in sorted(files.items()):
                info = zipfile.ZipInfo(name, stamp)
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                archive.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        with zipfile.ZipFile(temporary) as archive:
            if archive.testzip() is not None:
                raise ValueError('Package CRC verification failed')
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)
    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    target.with_suffix('.zip.sha256').write_text(f'{digest}  {target.name}\n', encoding='utf-8', newline='\n')
    return {'archive': target.name, 'bytes': target.stat().st_size, 'sha256': digest, 'files': len(files)}


def build(root=ROOT):
    root = Path(root).resolve()
    manifest, package = read(root / 'manifest.json'), read(root / 'package.json')
    version = manifest['version']
    if manifest['id'] != SYSTEM_ID:
        raise ValueError('The package identifier must not change')
    if version != package['version'] or len(version.split('.')) != 3 or not all(p.isdigit() for p in version.split('.')):
        raise ValueError('Manifest and package must use the same numeric release version')
    data = {'locales': load_locales(root / 'locales')}
    (root / 'system.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    moment = datetime.fromtimestamp(int(os.environ.get('SOURCE_DATE_EPOCH', '1798329600')), timezone.utc)
    output = root / 'dist'
    output.mkdir(exist_ok=True)
    return [write_archive(output / f'old-dragon-2-srd-{version}.zip', browser_files(root), moment.timetuple()[:6])]


if __name__ == '__main__':
    for report in build():
        print(json.dumps(report))
