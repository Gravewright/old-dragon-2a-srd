"""Build the compendiums from the SRD chapters published by the Old Dragon Editora.

Usage: python -I scripts/import_srd.py <folder with the SRD .md chapters>
Only the SRD text is read. Flavour lines are left out. Everything the reader does not
recognise stays as SRD text and is listed in compendiums/REVIEW.json.
"""
import hashlib
import json
from pathlib import Path
import re
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
from srd_text import lines, paragraphs, plain, sections, table  # noqa: E402
from srd_mechanics import CLASS_RULES, RACE_RULES, SPELL_MECHANICS  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
SYSTEM = 'gravewright.old-dragon-2'
NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, 'https://olddragon.com.br/livros/srd')
CHAPTERS = ['raca', 'classe', 'equipamento', 'magia', 'mestrando', 'monstros-a-d', 'monstros-e-k', 'monstros-l-z',
            'humanos-e-semi-humanos', 'campanha']
FOLDER = ['Old Dragon 2: SRD']
CONCEPTS = ['animal', 'besta', 'constructo', 'dragão', 'gigante', 'gosma', 'humanoide', 'humanoide monstruoso', 'inseto', 'morto-vivo', 'planta']
review = []


def slug(text):
    import unicodedata
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-')


def entry(chapter, kind, name, data, variant=''):
    return {'id': str(uuid.uuid5(NAMESPACE, f'{kind}/{slug(name)}{variant}')), 'name': name, 'type': kind, 'systemId': SYSTEM,
            'data': {**data, 'source': 'SRD', 'identifier': slug(name) + variant, 'provenance': {'license': 'CC-BY-SA-4.0', 'chapter': chapter, 'sha256': DIGESTS[chapter]}}}


def coins(text):
    """Price in copper pieces: 1 PO = 10 PP = 100 PC."""
    match = re.fullmatch(r'([\d.]+) (PO|PP|PC)', text)
    if not match:
        raise ValueError(f'Unknown price: {text}')
    return int(match.group(1).replace('.', '')) * {'PO': 100, 'PP': 10, 'PC': 1}[match.group(2)]


# ---- equipment
WEAPON_WORDS = ('pequena', 'média', 'grande', 'cortante', 'perfurante', 'impactante', 'duas mãos', 'haste', 'versátil', 'recarga', 'montada', 'contra investida', 'contrainvestida', 'madeira',
                'arremesso (', 'disparo (', 'peso e preço pelo conjunto de 20 unidades')
ARMOR_WORDS = ('leve', 'média', 'pesada', 'metal', 'madeira', 'couro', 'escudo')


def unread(words, allowed):
    """The table's words become fields. What has no field stays as text, so nothing is lost and nothing is repeated."""
    return ', '.join(word for word in words if not word.startswith(allowed)).capitalize()


def weapons(source):
    result, launcher = [], None
    for name, damage, load, text, cost in table(source, 'Armas')[1:]:
        words = [word.strip().rstrip('.').lower() for word in re.split(r'[,.]', text) if word.strip()]
        ammo = name.startswith('—')
        name = name.lstrip('— ').strip()
        reach = re.search(r'(Arremesso|Disparo) \((\d+)\)', text)
        flag = lambda *keys: any(word.startswith(key) for word in words for key in keys)
        data = {'description': unread(words, WEAPON_WORDS), 'damage': damage if re.fullmatch(r'\d+d\d+', damage) else '', 'load': 0 if load == '#' else int(load), 'cost': coins(cost), 'costText': cost,
                'size': next((size for size, word in {'small': 'pequena', 'medium': 'média', 'large': 'grande'}.items() if flag(word)), ''),
                'damageTypes': [kind for kind, word in {'slashing': 'cortante', 'piercing': 'perfurante', 'bludgeoning': 'impactante'}.items() if flag(word)],
                'twoHanded': flag('duas mãos'), 'versatile': flag('versátil'), 'polearm': flag('haste'), 'reload': flag('recarga'), 'mounted': flag('montada'),
                'brace': flag('contra investida', 'contrainvestida'), 'wood': flag('madeira'), 'range': int(reach.group(2)) if reach else 0,
                'attack': {'Arremesso': 'thrown', 'Disparo': 'shot'}[reach.group(1)] if reach else 'melee', 'quantity': 1}
        if ammo:
            data.update(attack='ammo', bundle=20, quantity=20, launcher=launcher)
            result.append(entry('equipamento', 'ammo', name, data))
            continue
        if data['attack'] == 'shot':
            data['ammo'] = 'virote' if 'virote' in damage else 'flecha'
            launcher = data['ammo']
        elif not data['damage']:
            raise ValueError(f'Weapon without damage: {name}')
        result.append(entry('equipamento', 'weapon', name, data))
    return result


def armors(source):
    result = []
    for name, bonus, load, text, cost in table(source, 'Armaduras')[1:]:
        category = 'shield' if name == 'Escudo' else {'leve': 'light', 'média': 'medium', 'pesada': 'heavy'}[text.split(',')[0].strip().lower()]
        result.append(entry('equipamento', 'armor', name, {'description': unread([word.strip().rstrip('.').lower() for word in text.split(',')], ARMOR_WORDS), 'bonus': int(bonus), 'load': int(load), 'category': category, 'cost': coins(cost), 'costText': cost,
                                                           'material': 'metal' if 'Metal' in text else 'wood' if 'Madeira' in text else 'leather', 'magicBonus': 0, 'quantity': 1}))
    return result


def goods(source):
    result = []
    for caption, category in (('Itens Gerais', 'gear'), ('Recipientes', 'container'), ('Montaria', 'transport')):
        for row in table(source, caption)[1:]:
            name, text, weight, cost = row if len(row) == 4 else (row[0], row[1], '', row[2])
            kilos = re.fullmatch(r'([\d,]+) kg', weight)
            hold = re.search(r'(?:até|Carrega até) ([\d.]+) moedas', text)
            result.append(entry('equipamento', 'gear', name, {
                'description': text, 'category': category, 'weight': float(kilos.group(1).replace(',', '.')) if kilos else 0, 'weightText': weight, 'cost': coins(cost), 'costText': cost,
                'coins': int(hold.group(1).replace('.', '')) if hold else 0, 'loadBonus': 5 if 'Adiciona 5 ao valor de carga' in text else 0, 'quantity': 1}, '-equipamento' if name == 'Martelo' else ''))
    for caption, fields in (('Máquinas de Cerco', ['CA', 'PV', 'MV', 'Ataque Inicial', 'Dano', 'Equipe']), ('Transporte Aquático', ['CA', 'PV', 'MV', 'Propulsão', 'Carga', 'Tripulação'])):
        for name, *values, cost in table(source, caption)[1:]:
            result.append(entry('equipamento', 'gear', name, {'description': '\n'.join(f'{key}: {value}' for key, value in zip(fields, values, strict=True)), 'category': 'siege' if 'Cerco' in caption else 'ship',
                                                              'weight': 0, 'weightText': '', 'cost': coins(cost), 'costText': cost, 'coins': 0, 'loadBonus': 0, 'quantity': 1}))
    return result


GROUPS = [('Espadas Mágicas', 'sword'), ('Armas Mágicas', 'weapon'), ('Armaduras Mágicas', 'armor'), ('Poções', 'potion'), ('Pergaminhos', 'scroll'), ('Anéis', 'ring'), ('Hastes Mágicas', 'wand'), ('Itens Mágicos Gerais', 'wondrous')]


def magic(source):
    body, result = lines(source), []
    chapters = dict(sections(body[next(i for i, line in enumerate(body) if line.startswith('## Itens Mágicos')) + 1:] + ['## fim'], 3))
    for group, category in GROUPS:
        for name, text in sections(chapters[group], 4):
            words = paragraphs(text)
            if name == 'Espadas Inteligentes' or not words:
                review.append({'kind': 'magic', 'name': name, 'reason': 'Tabela de geração; consulte o SRD.'})
                continue
            chaotic = '(Caótico)' in name or 'Amaldiçoad' in name
            name = name.replace(' (Caótico)', '').rstrip('.')
            heal = re.search(r'(?:Cura|cura|recupera|Recupera)\D{0,40}?(\d+d\d+(?:\+\d+)?) pontos de vida', words)
            charges = re.search(r'(\d+d\d+(?:\+\d+)?) cargas', words)
            result.append(entry('mestrando', 'magic', name, {'description': words, 'category': category, 'chaotic': chaotic, 'healing': heal.group(1) if heal else '', 'charges': charges.group(1) if charges else '',
                                                             'attackBonus': 0, 'damageBonus': 0, 'armorBonus': 0, 'saveBonus': 0, 'load': 0, 'quantity': 1}))
    return result


# ---- classes and races
ABILITY = re.compile(r'^\s*\*{4}(\d+)\*\*\s+(.+?):?\*\*:?\s*(.*)$')
IMPROVES = re.compile(r'^\s*\*{4}(\d+)\*{4}\s*(.*)$')


def abilities(source):
    found = []
    for line in source:
        start, better = ABILITY.match(line), IMPROVES.match(line)
        if start:
            found.append({'level': int(start.group(1)), 'name': plain(start.group(2)), 'lines': [start.group(3)], 'improves': []})
        elif better and found:
            found[-1]['improves'].append({'level': int(better.group(1)), 'text': plain(better.group(2))})
        elif found:
            found[-1]['lines'].append(line)
    for ability in found:
        words = paragraphs(ability.pop('lines'))
        ability['text'] = words[:1].upper() + words[1:]
        ability['id'] = slug(ability['name'])
    return found


def number(text):
    return 0 if text in ('-', '') else int(text.replace('.', ''))


def classes(source):
    result, bases = [], {}
    for name, body in sections(lines(source), 2):
        special = re.fullmatch(r'(.+) \((Guerreiro|Clérigo|Ladrão|Mago)\)', name)
        if name in ('Guerreiro', 'Clérigo', 'Ladrão', 'Mago'):
            levels = []
            for row in table(source, name)[1:]:
                xp, hp, ba, jp, special_xp, *slots = row[1:]
                levels.append({'xp': number(xp), 'specialXp': number(special_xp), 'hp': hp.lstrip('+'), 'ba': int(ba), 'jp': int(jp), 'slots': [number(value) for value in slots]})
            if len(levels) != 10:
                raise ValueError(f'{name}: {len(levels)} levels')
            main = dict(sections(body, 3))
            wanted = {'Armas': 'weapons', 'Armaduras': 'armors', 'Itens Mágicos': 'magicItems'}
            limits = {}
            for line in main['Habilidades de Classe']:
                bullet = re.match(r'\s*\* \*\*(Armas|Armaduras|Itens Mágicos):?\*\*:?\s*(.*)$', line)
                if bullet and wanted[bullet.group(1)] not in limits:
                    limits[wanted[bullet.group(1)]] = plain(bullet.group(2))
            talents = [{'id': slug(title), 'name': title, 'text': paragraphs(text), **({'secret': True} if 'em segredo pelo Mestre' in ' '.join(text) else {})} for title, text in sections(main.get('Descrição dos Talentos', []), 4)]
            bases[name] = entry('classe', 'class', name, {'description': '', 'levels': levels, 'limits': limits, 'abilities': abilities(main['Habilidades de Classe']), 'talents': talents, 'rules': CLASS_RULES[slug(name)]})
            result.append(bases[name])
        elif special:
            title, base = special.groups()
            restrictions = paragraphs(dict(sections(body, 3))['Restrições'][:next((i for i, line in enumerate(dict(sections(body, 3))['Restrições']) if ABILITY.match(line)), None)])
            result.append(entry('classe', 'specialization', title, {'description': '', 'base': slug(base), 'restrictions': restrictions, 'rituals': paragraphs([line for line in dict(sections(body, 3)).get('Rituais', []) if not ABILITY.match(line)]) if title == 'Bruxo' else '',
                                                                    'abilities': abilities(body), 'rules': CLASS_RULES[slug(title)]}))
    return result


def races(source):
    result = []
    for name, body in sections(lines(source), 2):
        text = '\n'.join(plain(line) for line in body)
        move = re.search(r'Movimento base d[oa]s .+? é (\d+) metros', text)
        dark = re.search(r'Infravisão de (\d+) metros', text)
        align = re.search(r'Alinhamento (.+?)\.?$', text, re.M)
        found = [ability for ability in abilities([line for line in body if not re.match(r'\s*\* \*\*(Movimento|Infravisão|Alinhamento)', line)])]
        result.append(entry('raca', 'race', name, {'description': '', 'movement': int(move.group(1)), 'infravision': int(dark.group(1)) if dark else 0, 'alignment': align.group(1).rstrip('.'), 'abilities': found, 'rules': RACE_RULES[slug(name)]}))
    return result


# ---- spells
SAVE = {'JPD': 'jpd', 'JPC': 'jpc', 'JPS': 'jps'}


def spells(source):
    result, exclusive = [], {'Ilusionista': 'ilusionista', 'Necromante': 'necromante'}
    for name, body in sections(lines(source), 3):
        circles = next((line for line in body if re.match(r'\*\*(Arcana|Divina|Ilusionista|Necromante)[^*]*\d', line)), None)
        if not circles:
            continue
        lists = {}
        for school, numbers in re.findall(r'(Arcana|Divina|Ilusionista|Necromante)s?\s+([\d, e]+)', plain(circles)):
            lists[exclusive.get(school, school.lower())] = [int(value) for value in re.findall(r'\d+', numbers)]
        row = next(line for line in body if line.startswith('|') and 'Alcance' not in line and not re.fullmatch(r'[|\-: ]+', line))
        reach, duration, save = [plain(cell) for cell in row.strip('|').split('|')]
        text = paragraphs([line for line in body if line is not circles and not line.startswith('|')])
        reversible = '(Reversível)' in name
        name = name.replace(' (Reversível)', '')
        kind = next((value for key, value in SAVE.items() if key in save), '')
        data = {'description': text, 'lists': lists, 'range': reach, 'duration': duration, 'save': save, 'saveType': kind, 'saveEffect': next((word for word in ('reduz', 'evita', 'nega') if word in save), ''), 'reversible': reversible}
        mechanics = SPELL_MECHANICS.get(name)
        if mechanics:
            rule = dict(mechanics)
            quote = rule.pop('quote')
            for part in quote if isinstance(quote, list) else [quote]:
                if part not in text:
                    raise ValueError(f'{name}: the SRD does not say "{part}"')
            data['mechanics'] = rule
        else:
            review.append({'kind': 'spell', 'name': name, 'reason': 'Efeito sem dano ou cura fixos; fica o texto do SRD.'})
        result.append(entry('magia', 'spell', name, data))
    unused = set(SPELL_MECHANICS) - {spell['name'] for spell in result}
    if unused:
        raise ValueError(f'Mechanics without a spell: {sorted(unused)}')
    return result


# ---- monsters
SIZES = {'miúdo': 'tiny', 'pequeno': 'small', 'médio': 'medium', 'grande': 'large', 'imenso': 'huge', 'colossal': 'colossal'}
ALIGN = {'ordeiro': 'law', 'neutro': 'neutral', 'caótico': 'chaos'}
MOVES = {'': 'walk', 'V': 'fly', 'N': 'swim', 'E': 'climb', 'C': 'burrow', 'O': 'other'}


def attack(text):
    match = re.fullmatch(r'(\d+) × (.+?)(?: ([+-]\d+))? \((.+)\)', text)
    if not match:
        raise ValueError(f'Unknown attack: {text}')
    times, name, bonus, damage = match.groups()
    parts = [part.strip() for part in damage.split(' + ')]
    result = {'name': name[:1].upper() + name[1:], 'times': int(times), 'bonus': int(bonus or 0), 'damage': '', 'effect': '', 'weapon': False, 'text': text}
    first = re.fullmatch(r'\d+d\d+(?:[+-]\d+)?', parts[0])
    arm = re.fullmatch(r'Arma(?: ([+-]\d+))?', parts[0])
    if first:
        result['damage'] = parts[0]
    elif arm:
        result.update(weapon=True, weaponBonus=int(arm.group(1) or 0))
    else:
        result['effect'] = parts[0]
    if len(parts) > 1:
        result['effect'] = ' + '.join(parts[1:])
    return result


def special(name, text, dice):
    """A special ability. Only one clear roll or save becomes a button."""
    ability = {'name': name, 'text': text}
    saves = sorted({SAVE[key] for key in re.findall(r'JP[DCS]', text)})
    if len(saves) == 1:
        ability['save'] = saves[0]
    if 'sempre perde a Iniciativa' in text:
        ability['last'] = True
    uses = re.search(r'(?<![\dd+])(\d+|uma|um|duas|três) ve(?:z|zes) (?:ao|por) dia', text, re.I)
    if uses:
        ability['uses'] = int({'uma': 1, 'um': 1, 'duas': 2, 'três': 3}.get(uses.group(1).lower(), uses.group(1)))
    breath = re.search(r'dano de uma baforada é igual ao número de seus dados de vida em (d\d+)', text)
    if breath and dice:
        stated = re.search(r'causa (\d+d\d+) de dano', text)
        formula = f'{dice}{breath.group(1)}'
        if stated and stated.group(1) != formula:
            review.append({'kind': 'monster', 'name': name, 'reason': f'O SRD diz {stated.group(1)}; os dados de vida dão {formula}.'})
            formula = stated.group(1)
        ability.update(damage=formula, half='reduzir o dano pela metade' in text)
    elif name.lower() != 'morto-vivo':
        # Holy water hurts the undead and "(4 para 1d4 de dano)" only explains worn equipment.
        amount = r'(\d+d\d+(?:\+\d+)?)'
        rolls = {found for pattern in (rf'(?<!para ){amount} (?:pontos )?de dano', rf'dano de {amount}(?! rodadas| turnos| dias| horas)', rf'dano de um ataque elétrico é de {amount}',
                                       rf'[Cc]ausa(?:ndo|m)?(?: automaticamente)? {amount} (?:por (?:rodada|sufocamento)|em um raio)') for found in re.findall(pattern, text)}
        if len(rolls) == 1:
            ability.update(damage=rolls.pop(), half=bool(re.search(r'(?:reduz\w*|dano)[^.]{0,40}(?:pela|à) metade|metade d(?:o dano|isso)', text)))
            if 'se for bem-sucedido, receberá apenas' in text:
                ability['always'] = True
        elif len(rolls) > 1:
            ability['open'] = 'mais de um dano no texto'
    return ability


def monsters(chapter, source):
    result, seen = [], set()
    for name, body in sections(lines(source, rules=True), 3):
        body = body[:next((i for i, line in enumerate(body) if line.startswith('#') or line.strip() == '---'), None)]
        header = next((i for i, line in enumerate(body) if re.match(r'\| *DV \[PV\]', line)), None)
        if header is None:
            continue
        order = [cell.strip() for cell in body[header].strip('|').split('|')]
        values = dict(zip(order, [cell.strip() for cell in body[header + 2].strip('|').split('|')], strict=True))
        short = re.fullmatch(r'(.+?) — ([A-ZÚ]+)–([NOC]) \[?([\d.]+)\s*XP\]?', name)
        data = {'dvText': values['DV [PV]'], 'jpText': values['JP'], 'xp': 0, 'encounter': '', 'lair': '', 'treasure': '', 'habitat': '', 'alignment': '', 'size': '', 'concept': ''}
        if short:
            name = short.group(1)
            data.update(size={'I': 'huge', 'C': 'colossal', 'G': 'large', 'M': 'medium', 'P': 'small', 'MI': 'tiny', 'MIÚ': 'tiny'}[short.group(2)], alignment={'O': 'law', 'N': 'neutral', 'C': 'chaos'}[short.group(3)], xp=number(short.group(4)))
        else:
            kind = next((plain(line) for line in body[:header] if line.startswith('**')), '')
            match = re.fullmatch(r'(.+?), (.+?) e (.+?)(?: ◆ (.+))?', kind)
            if not match:
                raise ValueError(f'{name}: unknown type line "{kind}"')
            concept, size, align, habitat = match.groups()
            data.update(concept=concept, size=SIZES.get(size.lower(), ''), alignment=ALIGN.get(align.lower(), ''), typeText=kind, habitat=habitat or '')
            if not data['size'] or not data['alignment']:
                review.append({'kind': 'monster', 'name': name, 'reason': f'Tamanho ou alinhamento fora da lista: {kind}'})
            extra = next(i for i, line in enumerate(body) if line.startswith('| Encontro'))
            encounter, xp, treasure = [cell.strip() for cell in body[extra + 2].strip('|').split('|')]
            groups = re.fullmatch(r'(.*?)(?: \((.+)\))?', encounter)
            data.update(encounter=groups.group(1), lair=groups.group(2) or '', treasure='' if treasure == '-' else treasure, xpText=xp.replace('EspecialXP', 'Especial'))
            data['xp'] = number(re.sub(r'\D', '', xp)) if re.fullmatch(r'[\d.]+ ?XP', xp) else 0
        life = re.fullmatch(r'(½|\d+)([+-]\d+)? \[(\d+)\]', values['DV [PV]'])
        data['dv'] = (0.5 if life.group(1) == '½' else int(life.group(1))) if life else 0
        data['dvBonus'] = int(life.group(2) or 0) if life else 0
        hp = int(life.group(3)) if life else 0
        if not life:
            review.append({'kind': 'monster', 'name': name, 'reason': f'Dados de vida variáveis: {values["DV [PV]"]}'})
        armour = [int(value) for value in re.findall(r'\d+', values['CA'])]
        data.update(ac=armour[0] if armour else 10, acText=values['CA'], acAlt=armour[1:], jp=int(values['JP']) if values['JP'].isdigit() else 0)
        # A few compact blocks print the movement under "MO" and the morale under "MV".
        move, morale = values['MV'], values['MO']
        if not morale.isdigit() and move.isdigit():
            move, morale = morale, move
            review.append({'kind': 'monster', 'name': name, 'reason': 'Moral e movimento vêm trocados no SRD; foram lidos pela unidade.'})
        data['morale'] = int(morale) if morale.isdigit() else 0
        data['movement'] = {MOVES[unit]: int(value) for value, unit in re.findall(r'(\d+)([VNECO]?)', move)}
        attacks = next((line for line in body if line.startswith('**Ataques')), '')
        data['attacks'] = [attack(part.strip()) for part in re.sub(r'^\*\*Ataques:?\*\*:?\s*', '', attacks).split(';') if part.strip() and part.strip() != '-']
        start = body.index(attacks) + 1 if attacks else header + 3
        dice = life.group(1) if life and life.group(1) != '½' else ''
        data['abilities'], notes = [], []
        for line in body[start:]:
            bullet = re.match(r'\s*[*-]\s+\*\*(.+?):?\*\*:?\s*(.*)$', line)
            if bullet:
                data['abilities'].append(special(plain(bullet.group(1)), plain(bullet.group(2)), dice))
            elif plain(line) and not line.startswith('|'):
                words = plain(line).lstrip('- ')
                if data['abilities']:
                    data['abilities'][-1]['text'] += '\n' + words
                else:
                    notes.append(words)
        data['notes'] = '\n'.join(notes)
        data['bars'] = {'bar_1': {'value': hp, 'max': hp}}
        key = slug(name)
        if key in seen:
            raise ValueError(f'Repeated monster: {name}')
        seen.add(key)
        result.append(entry(chapter, 'monster', name, data))
    return result


def main(folder):
    folder = Path(folder)
    source = {name: (folder / f'{name}.md').read_text(encoding='utf-8') for name in CHAPTERS}
    DIGESTS.update({name: hashlib.sha256((folder / f'{name}.md').read_bytes()).hexdigest() for name in CHAPTERS})
    klass = classes(source['classe'])
    pack = lambda key, label, entries, kind='item_pack': {'id': f'od2-{key}', 'label': label, 'type': kind, 'entries': entries}
    folk = []
    for row in (row for chapter in ('humanos-e-semi-humanos', 'campanha') for row in monsters(chapter, source[chapter])):
        # The mercenaries are printed in both chapters; the numbers must agree.
        twin = next((known for known in folk if known['id'] == row['id']), None)
        if not twin:
            folk.append(row)
        elif any(twin['data'][key] != row['data'][key] for key in ('dvText', 'acText', 'jp', 'morale', 'movement', 'attacks', 'xp')):
            raise ValueError(f'{row["name"]}: the two chapters disagree')
    beasts = [row for chapter in ('monstros-a-d', 'monstros-e-k', 'monstros-l-z', 'mestrando') for row in monsters(chapter, source[chapter])]
    files = {
        'personagem': [pack('races', 'Raças', races(source['raca'])), pack('classes', 'Classes', [row for row in klass if row['type'] == 'class']), pack('specializations', 'Especializações', [row for row in klass if row['type'] == 'specialization'])],
        'equipamento': [pack('weapons', 'Armas', weapons(source['equipamento'])), pack('armors', 'Armaduras', armors(source['equipamento'])), pack('gear', 'Equipamento', goods(source['equipamento'])), pack('magic', 'Itens Mágicos', magic(source['mestrando']))],
        'magias': [pack('spells', 'Magias', spells(source['magia']), 'spell_pack')],
        'monstros': [pack('monsters', 'Monstros', sorted(beasts, key=lambda row: slug(row['name'])), 'actor_pack'), pack('people', 'Humanos e Semi-humanos', sorted(folk, key=lambda row: slug(row['name'])), 'actor_pack')],
    }
    counts, ids = {}, set()
    for name, packs in files.items():
        for item in (row for current in packs for row in current['entries']):
            if item['id'] in ids:
                raise ValueError(f'Repeated id: {item["name"]}')
            ids.add(item['id'])
        document = {'name': f'Old Dragon 2: SRD / {name.title()}', 'folder': FOLDER, 'language': 'pt-BR', 'license': 'CC-BY-SA-4.0', 'packs': packs}
        (ROOT / 'compendiums' / f'{name}.json').write_text(json.dumps(document, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
        counts.update({current['id']: len(current['entries']) for current in packs})
    (ROOT / 'compendiums/PROVENANCE.json').write_text(json.dumps({
        'work': 'Old Dragon 2ª Edição: Documento de Referência do Sistema (SRD)', 'publisher': 'Old Dragon Editora', 'authors': ['Antonio Sá Neto', 'Dan Ramos', 'Fabiano Neme'],
        'license': 'CC-BY-SA-4.0', 'licenseUrl': 'https://creativecommons.org/licenses/by-sa/4.0/', 'url': 'https://olddragon.com.br/livros/srd', 'changes': 'Texto estruturado em campos; textos de ambientação deixados de fora.',
        'chapters': DIGESTS, 'counts': counts}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (ROOT / 'compendiums/REVIEW.json').write_text(json.dumps(review, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(json.dumps(counts, ensure_ascii=False), len(review), 'notes')


DIGESTS = {}
if __name__ == '__main__':
    main(sys.argv[1])
