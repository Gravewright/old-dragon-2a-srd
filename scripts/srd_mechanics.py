"""Numbers of the SRD that the runtime applies. Every spell quotes the sentence it came from;
the importer refuses to build when the SRD no longer contains that sentence."""


def dice(die, base=1, per=0, every=1, most=0, plus=0, plus_per=0, plus_every=1, plus_most=0, kind=''):
    """`base`d`die`, `per` more dice each `every` levels up to `most`; the same for the fixed part."""
    rule = {'die': die, 'base': base}
    if per:
        rule.update(per=per, every=every)
    if most:
        rule['max'] = most
    if plus or plus_per:
        rule['bonus'] = {'base': plus, 'per': plus_per, 'every': plus_every, 'max': plus_most}
    if kind:
        rule['type'] = kind
    return rule


def damage(*parts, **more):
    return {'kind': 'damage', 'options': [{'name': '', 'parts': list(parts), **more}]}


HALF = 'reduz o dano pela metade'

SPELL_MECHANICS = {
    'Armadilha de Fogo': {**damage(dice(4, plus_per=1, kind='fire'), half=True, area=2), 'quote': ['1d4 pontos de dano + 1 ponto de dano por nível', HALF]},
    'Bola de Fogo': {**damage(dice(6, base=0, per=1, most=10, kind='fire'), half=True, area=6), 'quote': '1d6 por nível do conjurador (máximo 10d6)'},
    'Bom Fruto': {'kind': 'healing', 'options': [{'name': '', 'parts': [{'die': 0, 'base': 0, 'bonus': {'base': 0, 'per': 1, 'every': 1, 'max': 8}}]}],
                  'quote': ['recuperará 1 ponto de vida perdido por nível do conjurador', 'apenas 8 pontos de vida podem ser recuperados']},
    'Causar Ferimentos': {'kind': 'damage', 'options': [{'name': '', 'parts': [dice(8)], 'touch': True, 'byCircle': {'3': 2, '5': 3}}], 'quote': ['Cura 1d8 pontos de vida', '3º círculo: para curar 2d8', '5º círculo: para curar 3d8', 'causar dano ao invés de curar']},
    'Chuva de Meteoros': {'kind': 'damage', 'options': [{'name': '4 bolas de fogo', 'count': {'base': 4}, 'parts': [dice(6, base=10, kind='fire')], 'half': True}, {'name': '8 bolas de fogo', 'count': {'base': 8}, 'parts': [dice(6, base=5, kind='fire')], 'half': True, 'area': 1.5}],
                          'quote': ['4 bolas de fogo normais causando 10d6', '8 bolas de fogo de 3 metros de diâmetro causando 5d6', HALF]},
    'Convocar Insetos': {'kind': 'damage', 'options': [{'name': 'Ignorar a nuvem', 'parts': [dice(4)]}, {'name': 'Desvencilhar', 'parts': [dice(3)]}], 'quote': ['apenas 1d3 pontos de dano por rodada', '1d4 pontos de dano por rodada']},
    'Convocar Relâmpagos': {**damage(dice(8, base=2, per=1, most=8, kind='electric'), half=True, area=3), 'quote': '2d8 pontos de dano +1d8 pontos de dano adicionais por nível do conjurador (máximo de 8d8)'},
    'Curar Ferimentos': {'kind': 'healing', 'options': [{'name': '', 'parts': [dice(8)], 'byCircle': {'3': 2, '5': 3}}], 'quote': ['Cura 1d8 pontos de vida', '3º círculo: para curar 2d8', '5º círculo: para curar 3d8']},
    'Desintegrar': {'kind': 'damage', 'options': [{'name': '', 'parts': [dice(8, base=8)], 'save': 'jpc', 'onSuccess': True}], 'quote': 'JPC para evitar a desintegração, sofrendo 8d8 pontos de dano'},
    'Esfera Gélida': {'kind': 'damage', 'options': [{'name': 'Raio Gélido', 'parts': [dice(4, plus_per=1, kind='cold')], 'half': True}, {'name': 'Globo de Frio', 'parts': [dice(6, base=6, kind='cold')], 'half': True, 'area': 3}],
                      'quote': ['causando 1d4 pontos de dano +1 de dano por nível', 'causando 6d6 pontos de dano em todas as criaturas em uma distância de até 3 metros']},
    'Flecha Ácida': {**damage(dice(4, kind='acid'), half=True, attack='ranged'), 'quote': 'causando 1d4 de dano ácido'},
    'Flecha de Chamas': {**damage(dice(6, kind='piercing'), dice(6, base=2, kind='fire'), attack='ranged', count={'per': 1, 'every': 5, 'min': 1}), 'quote': ['1 para cada 5 níveis do conjurador', '1d6 pontos de dano pela perfuração e outros 2d6 pontos de dano por fogo']},
    'Mãos Flamejantes': {**damage(dice(3, plus_per=2, plus_most=20, kind='fire'), half=True, cone=True), 'quote': '1d3 pontos de dano +2 pontos de dano adicionais por nível do conjurador até um máximo de +20'},
    'Martelo Espiritual': {**damage(dice(4, plus_per=1), attack='own', attackBonus={'per': 1, 'every': 5}), 'quote': ['bônus de ataque +1 para cada 5 níveis', '1d4 pontos de dano além de receber um bônus no dano de +1 por nível']},
    'Meteoros Instantâneos': {**damage(dice(4, base=2, kind='fire'), attack='ranged'), 'quote': 'causando 2d4 pontos de dano de fogo'},
    'Mísseis Mágicos': {**damage(dice(4, plus_per=1, plus_most=5), count={'base': 1, 'per': 1, 'every': 3, 'from': 1, 'max': 5}, auto=True), 'quote': ['1d4 pontos +1 por nível, até um máximo de +5', '2 mísseis no 4º nível, 3 mísseis no 7º, 4 mísseis no 10º, e 5 mísseis no 13º']},
    'Relâmpago': {'kind': 'damage', 'options': [{'name': '1º alvo', 'parts': [dice(8, per=1, every=2, most=10, kind='electric')], 'half': True}, {'name': '2º alvo', 'parts': [dice(6, per=1, every=2, most=10, kind='electric')], 'half': True}, {'name': '3º alvo', 'parts': [dice(4, base=0, per=1, every=2, most=10, kind='electric')], 'half': True}],
                  'quote': ['1d8 pontos de dano +1d8 de dano para cada 2 níveis do conjurador até um máximo de 10d8', '1d6 pontos de dano +1d6 pontos de dano a cada 2 níveis de conjurador até um máximo de 10d6', '1d4 pontos de dano a cada 2 níveis de conjurador até um máximo de 10d4']},
    'Símbolo de Proteção': {**damage(dice(4, base=0, per=1)), 'quote': '1d4 de dano por nível do conjurador'},
    'Teia': {'kind': 'damage', 'options': [{'name': 'Teia em chamas', 'parts': [dice(6, kind='fire')]}], 'quote': 'Criaturas presas na teia recebem 1d6 de dano por rodada'},
    'Tempestade Glacial': {'kind': 'damage', 'options': [{'name': 'Dentro do vórtice', 'parts': [dice(6, kind='cold'), dice(6)], 'half': True, 'area': 3}, {'name': 'Só granizo', 'parts': [dice(6)], 'half': True, 'area': 6}],
                           'quote': ['causando 1d6 de dano por frio a todas as criaturas dentro da tempestade', 'dano adicional de 1d6', 'até 6 metros de distância do centro']},
    'Toque Sombrio': {'kind': 'damage', 'options': [{'name': '', 'parts': [dice(4)], 'attack': 'touch'}], 'quote': 'perca 1d4 pontos de vida'},
}

THIEF = ['armadilha', 'arrombar', 'escalar', 'furtividade', 'punga']


def swap(**changes):
    return [changes.get(talent, talent) for talent in THIEF]


# Applied by rules.js. `keeps` lists the abilities of the base class that the specialist still has;
# `frozen` ones stop improving.
CLASS_RULES = {
    'guerreiro': {'hitDie': 10},
    'barbaro': {'keeps': ['aparar', 'maestria-em-arma'], 'frozen': ['maestria-em-arma'], 'hpPerLevel': 2, 'saves': {'jpc': 2}},
    'paladino': {'keeps': ['aparar', 'maestria-em-arma'], 'frozen': ['maestria-em-arma'], 'alignment': ['law'], 'uses': {'cura-pelas-maos': {'1': 0, '3': 1}}},
    'anao-aventureiro': {'keeps': [], 'race': 'anao', 'hitDieFrom': {'3': 12}, 'averageHp': {'from': 3, 'value': 6}, 'racialWeapon': {'names': ['machado', 'martelo'], 'damage': 2}},
    'arqueiro': {'keeps': ['aparar', 'maestria-em-arma'], 'frozen': ['maestria-em-arma'], 'bowStrength': 3},
    'clerigo': {'hitDie': 8, 'casting': {'list': 'divina', 'ability': 'wis'}, 'uses': {'afastar-mortos-vivos': {'1': 1, '3': 2, '10': 3}}},
    'druida': {'keeps': ['magias-divinas'], 'alignment': ['neutral'], 'uses': {'transformacao': {'1': 0, '6': 3}}},
    'academico': {'keeps': ['magias-divinas'], 'alignment': ['neutral'], 'chances': {'conhecimento-academico': {'1': 2, '3': 3, '6': 4}, 'identificar-itens': {'10': 2}}},
    'xama': {'keeps': ['magias-divinas'], 'alignment': ['neutral']},
    'proscrito': {'keeps': [], 'attackFrom': {'3': 1}, 'casting': {'list': 'divina', 'ability': 'wis', 'from': 10, 'maxCircle': 1}, 'uses': {'afetar-mortos-vivos': {'1': 0, '6': 1}}},
    'ladrao': {'hitDie': 6, 'talents': THIEF, 'sneak': {'1': 2, '6': 3, '10': 4}, 'chances': {'ouvir-ruidos': {'1': 2, '3': 3, '6': 4, '10': 5}}, 'halfArmor': ['medium', 'heavy', 'shield'], 'hardWeapons': ['large']},
    'ranger': {'keeps': ['talentos-de-ladrao'], 'talents': swap(arrombar='percepcao', punga='rastrear'), 'sneak': None, 'drops': ['ouvir-ruidos'], 'warrior': 3},
    'bardo': {'keeps': ['talentos-de-ladrao', 'ouvir-ruidos'], 'talents': swap(arrombar='cultura', armadilha='decifrar'), 'sneak': None, 'chances': {'influenciar': {'1': 2}}},
    'assassino': {'keeps': ['talentos-de-ladrao'], 'talents': swap(armadilha='veneno', punga='disfarce'), 'sneak': {'1': 2, '10': 3}, 'drops': ['ouvir-ruidos'], 'chances': {'assassinato': {'6': 2, '10': 3}}},
    'halfling-aventureiro': {'keeps': ['talentos-de-ladrao'], 'race': 'halfling', 'talents': swap(armadilha='senso-de-perigo'), 'sneak': None, 'drops': ['ouvir-ruidos'], 'racialWeapon': {'attack': 'thrown', 'damage': 2}},
    'mago': {'hitDie': 4, 'casting': {'list': 'arcana', 'ability': 'int', 'book': True}, 'halfArmor': ['light', 'medium', 'heavy', 'shield'], 'armorBlocksSpells': True, 'hardWeapons': ['medium', 'large'], 'uses': {'ler-magias': {'1': 'level'}, 'detectar-magias': {'1': 'level'}}},
    'ilusionista': {'keeps': ['magias-arcanas', 'ler-magias', 'detectar-magias'], 'casting': {'maxCircle': 6, 'exclusive': 'ilusionista'}},
    'necromante': {'keeps': ['magias-arcanas', 'ler-magias', 'detectar-magias'], 'casting': {'maxCircle': 6, 'exclusive': 'necromante'}},
    'bruxo': {'keeps': ['ler-magias', 'detectar-magias'], 'casting': {'extra': False, 'book': False, 'circleFrom': {'1': 1, '2': 3, '3': 6, '4': 10, '5': 10, '6': 10}}, 'ownEquipment': True},
    'elfo-aventureiro': {'keeps': [], 'race': 'elfo', 'hpPerLevel': 1, 'casting': {'from': 3, 'first': [1], 'behind': 5}, 'racialWeapon': {'names': ['cimitarra', 'arco'], 'damage': 2}, 'ownEquipment': True},
}

RACE_RULES = {
    'humano': {'xp': 10, 'saveChoice': ['jpd', 'jpc', 'jps']},
    'elfo': {'saves': {'jpd': 1}, 'bowDamage': 1},
    'anao': {'saves': {'jpc': 1}, 'maxWeapon': 'medium'},
    'halfling': {'saves': {'jps': 1}, 'thrownEasy': True, 'maxWeapon': 'medium', 'mediumTwoHanded': True, 'talent': 'furtividade', 'armor': 'leather'},
    'meio-elfo': {'xp': 5, 'saveChoice': ['jpc', 'jpd']},
    'gnomo': {'saveChoice': ['jpc', 'jps'], 'maxWeapon': 'medium', 'mediumTwoHanded': True},
}

