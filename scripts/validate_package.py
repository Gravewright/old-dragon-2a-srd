"""Check the built package against the promises it makes: content, licenses, languages and files."""
from collections import Counter
import hashlib
import json
import re
import zipfile

from build import ROOT, SYSTEM_ID, browser_files, read
from validate_locales import load_locales

ATTRIBUTION = ('Old Dragon 2ª Edição © 2023 da Old Dragon Editora está licenciado sob CC BY-SA 4.0 e é uma criação de Antonio Sá Neto, Dan Ramos e Fabiano Neme '
               'baseado nos originais de Gary Gygax e Dave Arneson.')
# The seals are used without alteration.
SEALS = {'assets/compatible-od2.svg', 'assets/by-sa.svg'}


def data(root=ROOT):
    manifest, provenance = read(root / 'manifest.json'), read(root / 'compendiums/PROVENANCE.json')
    chapters, seen, counts = provenance['chapters'], set(), Counter()
    types = {item['id'] for item in manifest['system']['actorTypes'] + manifest['system']['itemTypes']}
    packs = []
    for name in manifest['content']['compendiums']:
        collection = read(root / name)
        assert collection['license'] == 'CC-BY-SA-4.0' and collection['language'] == 'pt-BR', name
        for pack in collection['packs']:
            packs.append(pack['id'])
            for entry in pack['entries']:
                where, values = f"{pack['id']}/{entry['name']}", entry['data']
                assert entry['id'] not in seen and entry['id'].isascii(), where
                seen.add(entry['id'])
                assert entry['systemId'] == SYSTEM_ID and entry['type'] in types, where
                origin = values['provenance']
                assert values['source'] == 'SRD' and origin['license'] == 'CC-BY-SA-4.0', where
                assert chapters[origin['chapter']] == origin['sha256'], where
                counts[entry['type']] += 1
    listed = re.search(r'SRD_PACKS=Object\.freeze\(\{(.*?)\}\)', (root / 'sources.js').read_text(encoding='utf-8'), re.S).group(1)
    assert all(pack in listed for pack in packs), 'sources.js must know every SRD pack'
    return dict(counts)


def words(root=ROOT):
    catalogs = load_locales(root / 'locales')
    assert read(root / 'system.json')['locales'] == catalogs, 'Rebuild system.json after editing catalogs'
    code = '\n'.join(path.read_text(encoding='utf-8') for path in root.glob('*.js'))
    used = set(re.findall(r"\bt\('([\w.-]+)'", code))
    assert not used - catalogs['en'].keys(), f'Text without translation: {sorted(used - catalogs["en"].keys())}'
    prefixes = {key.rsplit('.', 1)[0] + '.' for key in re.findall(r'`([\w.-]+\.)\$\{', code)} | set(re.findall(r'`([\w.-]+\.)\$\{', code))
    prefixes |= {name + '.' for name in re.findall(r"\bsame\('([\w.-]+)'\)", code)} | {'actorType.', 'effect.'}
    idle = [key for key in catalogs['en'] if key not in code and not any(key.startswith(prefix) for prefix in prefixes)]
    assert not idle, f'Translations nothing uses: {idle}'
    return {'messages': len(catalogs['en'])}


def files(root=ROOT):
    names = browser_files(root)
    text = (root / 'NOTICE.md').read_text(encoding='utf-8')
    assert ATTRIBUTION in text and 'neither official nor endorsed' in text
    shown = (root / 'about.js').read_text(encoding='utf-8')
    assert all(part in shown for part in ('Old Dragon 2ª edição', 'Old Dragon Editora', ' está licenciado sob ', 'CC BY-SA 4.0', 'Antonio Sá Neto', 'Dan Ramos', 'Fabiano Neme', *SEALS))
    assert SEALS <= names.keys()
    images = {name for name in names if name.startswith('assets/') and not name.startswith('assets/fonts/')}
    assert images == SEALS | {'assets/banner.svg'}, f'Unexpected artwork: {sorted(images)}'
    version = read(root / 'manifest.json')['version']
    target = root / f'dist/old-dragon-2-srd-{version}.zip'
    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    assert (root / f'dist/{target.name}.sha256').read_text(encoding='utf-8').split()[0] == digest
    with zipfile.ZipFile(target) as archive:
        assert archive.testzip() is None and set(archive.namelist()) == set(names)
        assert all(archive.read(name) == path.read_bytes() for name, path in names.items()), 'Rebuild the ZIP'
    return {'files': len(names), 'bytes': target.stat().st_size, 'sha256': digest}


if __name__ == '__main__':
    report = {'data': data(), 'words': words(), 'package': files()}
    print(json.dumps(report, ensure_ascii=False, indent=1))
