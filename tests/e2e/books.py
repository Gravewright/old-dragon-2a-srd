"""Invented content modules, renamed from SRD entries, to stand beside the SRD in a disposable table."""
import copy
import json
import unicodedata
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]


def slug_of(name):
    return unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower().replace(' ', '-')


def entries():
    return [row for name in ('personagem', 'equipamento', 'magias') for pack in json.loads((ROOT / f'compendiums/{name}.json').read_text(encoding='utf-8'))['packs'] for row in pack['entries']]


def like(name, kind, renamed, **data):
    entry = copy.deepcopy(next(row for row in entries() if row['name'] == name and row['type'] == kind))
    identifier = slug_of(renamed)
    entry.update(id='book-' + identifier, name=renamed)
    entry['data'].update(identifier=identifier, source='Teste', **data)
    entry['data'].pop('provenance', None)
    return entry


def pack(folder, name, rows):
    """One content module: its packs become one checkbox in the table settings."""
    slug = slug_of(name)
    packs = [{'id': f'{slug}-{kind}', 'label': kind.title(), 'type': 'spell_pack' if kind == 'spell' else 'item_pack', 'entries': [row for row in rows if row['type'] == kind]} for kind in sorted({row['type'] for row in rows})]
    manifest = {'id': 'review.' + slug, 'name': name, 'version': '1.0.0', 'sdk': {'requires': '>=1.0.0 <2.0.0', 'tested': '1.0.0'}, 'description': 'Invented content.', 'author': 'Review', 'license': 'CC-BY-SA-4.0',
                'content': {'compendiums': ['compendiums/book.json'], 'requiresSystem': {'id': 'gravewright.old-dragon-2'}}}
    path = Path(folder) / f'{slug}.zip'
    with ZipFile(path, 'w') as archive:
        archive.writestr('manifest.json', json.dumps(manifest))
        archive.writestr('compendiums/book.json', json.dumps({'name': 'Conteúdo', 'folder': [name], 'packs': packs}))
    return path


def review_books(folder):
    return [pack(folder, 'Livro do Lago', [like('Elfo', 'race', 'Povo do Lago'), like('Mago', 'class', 'Tecelão das Águas'), like('Mísseis Mágicos', 'spell', 'Lança de Gelo')]),
            pack(folder, 'Livro da Forja', [like('Espada Longa', 'weapon', 'Lâmina da Forja', damage='2d6'), like('Anão', 'race', 'Povo da Forja')])]


if __name__ == '__main__':
    import sys
    for path in review_books(sys.argv[1]):
        print(path)
