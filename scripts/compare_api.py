"""Compare the imported numbers with a saved copy of the public API: python -I scripts/compare_api.py <monstros.json> <classes.json>."""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
read = lambda path: json.loads(Path(path).read_text(encoding='utf-8'))
entries = lambda name: [row for pack in read(ROOT / f'compendiums/{name}.json')['packs'] for row in pack['entries']]
key = lambda text: re.sub(r'[^a-z0-9]', '', text.lower().translate(str.maketrans('áàâãéêíóôõúüç', 'aaaaeeiooouuc')))

creatures = {key(row['name']): row for row in entries('monstros')}
differences, checked = [], 0
for row in read(sys.argv[1]):
    mine = creatures.get(key(row['name']))
    if not mine:
        differences.append((row['name'], 'only in the API', '', ''))
        continue
    checked += 1
    data = mine['data']
    pairs = {'PV': (str(data['bars']['bar_1']['max']), str(row['pv'])), 'CA': (data['acText'], str(row['ca'])), 'JP': (data['jpText'], str(row['jp'])),
             'MO': (str(data['morale']), str(row['mo'])), 'XP': (str(data['xp']), re.sub(r'\D', '', str(row['xp']))),
             'MV': (str(data['movement'].get('walk')), str(row['mv'])), 'MVV': (str(data['movement'].get('fly')), str(row['mvv'])),
             'ataques': (' | '.join(f"{a['times']} {a['bonus']} {a['damage'] or a['effect'] or 'Arma'}" for a in data['attacks']),
                         ' | '.join(f"{a['times']} {a['ba'] or 0} {(a['damage_description'] or '').split(' + ')[0]}" for a in row['attacks']))}
    differences += [(row['name'], field, left, right) for field, (left, right) in pairs.items() if left != right]
for name, row in {key(r['name']): r for r in read(sys.argv[2])}.items():
    mine = next((entry['data'] for entry in entries('personagem') if key(entry['name']) == name), None)
    if mine and 'levels' in mine:
        checked += 1
        for index, level in enumerate(mine['levels'], 1):
            other = row['levels'][str(index)]
            if (level['ba'], level['jp'], level['xp']) != (other['ba'], other['jp'], other.get('xp', 0)):
                differences.append((row['name'], f'nível {index}', str((level['ba'], level['jp'], level['xp'])), str((other['ba'], other['jp'], other.get('xp', 0)))))
print(f'{checked} records compared, {len(differences)} differences')
for name, field, left, right in differences:
    print(f'{name} · {field}: SRD {left} · API {right}')
