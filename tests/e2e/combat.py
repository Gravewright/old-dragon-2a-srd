"""A whole fight in real browsers: the game master and two players, from the initiative to the last hit point."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from table import CHROMIUM, Member
from waiting import until


def entry(name, kind):
    for file in ('personagem', 'equipamento', 'magias'):
        for pack in json.loads((Path(__file__).resolve().parents[2] / f'compendiums/{file}.json').read_text(encoding='utf-8'))['packs']:
            for row in pack['entries']:
                if row['name'] == name and row['type'] == kind:
                    return row


def owned(name, kind, **extra):
    row = entry(name, kind)
    return {'id': kind + '-' + name.lower().replace(' ', '-'), 'sourceId': row['id'], 'name': name, 'type': kind, 'quantity': 1, 'equipped': False, 'enabled': True, 'data': row['data'], **extra}


def hero(race, cls, level, items=(), spells=(), **extra):
    return {'level': level, 'bars': {'bar_1': {'value': 6 * level, 'max': 6 * level}}, 'hpMode': 'rolled', 'hpRolls': [6] * level, 'abilities': {'str': 16, 'dex': 14, 'con': 13, 'int': 16, 'wis': 12, 'cha': 10}, 'build': {'race': entry(race, 'race'), 'class': entry(cls, 'class'), 'specialization': None},
            'items': list(items), 'spells': list(spells), 'currency': {'po': 20, 'pp': 0, 'pc': 0}, **extra}


class Fight:
    def __init__(self, browser, seed, shots=None):
        self.gm, self.fighter, self.mage = (Member(browser, seed, who) for who in ('gm', 'player', 'reader'))
        self.shots = Path(shots) if shots else None
        gm = self.gm
        gm.js('for(const actor of (await g.actors.state()).actors)await g.actors.delete({id:actor.id,version:actor.version});')
        self.actors = {
            'Bruna': gm.create('Bruna', data=hero('Humano', 'Guerreiro', 3, [owned('Espada Longa', 'weapon', equipped=True), owned('Arco Curto', 'weapon', equipped=True), owned('Flecha de Caça', 'ammo', quantity=3), owned('Escudo', 'armor', equipped=True)]), owner='player'),
            'Ciro': gm.create('Ciro', data=hero('Elfo', 'Mago', 5, [owned('Adaga', 'weapon', equipped=True)], [owned('Mísseis Mágicos', 'spell'), owned('Bola de Fogo', 'spell')]), owner='reader'),
            'Dragão Vermelho': gm.bring('Dragão Vermelho'), 'Orc': gm.bring('Orc'), 'Zumbi': gm.bring('Zumbi')}
        self.tokens = {name: gm.place(actor, 2 + index % 4 * 3, 3 + index // 4 * 3) for index, (name, actor) in enumerate(self.actors.items())}

    def shot(self, target, name):
        if self.shots:
            self.shots.mkdir(parents=True, exist_ok=True)
            target.screenshot(path=str(self.shots / f'{name}.png'))

    def sheet(self, name):
        return self.gm.data(self.actors[name], self.tokens[name])

    def hp(self, name):
        return self.sheet(name)['bars']['bar_1']['value']

    def attack(self):
        """The fighter aims at the orc; the game master reads the armour class and applies the damage."""
        page, sheet = self.fighter, self.fighter.open(self.actors['Bruna'])
        sheet.locator('.od2-line-name', has_text='Espada Longa').click()
        window = page.modal()
        window.get_by_label('Target', exact=True).select_option(label='Orc')
        self.shot(window, 'attack')
        window.locator('.od2-modal-body > .od2-primary, button[type=submit]').first.click()
        expect(window.locator('.od2-outcome')).to_be_visible(timeout=20000)
        window.locator('.od2-results input[type=checkbox]').set_checked(False)
        window.locator('.od2-results .od2-primary').click()
        attack, damage = page.heard('Attack'), page.heard('Damage')
        assert attack['text'] == 'Attack · Espada Longa → Orc', attack
        assert attack['roll']['expression'].replace(' ', '') == '1d20+5', attack  # BA 3 + Força 2
        assert damage['roll']['expression'].replace(' ', '') == 'max(1,1d8+2)', damage
        before = self.hp('Orc')
        self.show_chat(self.gm)
        message = self.gm.page.locator(f'article[data-message-id="{damage["id"]}"]')
        self.shot(self.gm.page, 'chat')
        message.locator('.od2-chat-actions button').click()
        window = self.gm.modal()
        expect(window.locator('.od2-target-row').filter(has_text='Orc').locator('input[type=checkbox]')).to_be_checked()
        self.shot(window, 'apply')
        window.locator('button[type=submit]').click()
        until(self.gm.page, 'async a=>{const s=await window.gravewright.actors.sheet(a[0],{tokenId:a[1]});return s.data.bars.bar_1.value===a[2];}', [self.actors['Orc'], self.tokens['Orc'], max(0, before - self.total(damage))])
        page.close_windows(), self.gm.close_windows()

    @staticmethod
    def total(message):
        result = message['roll']['result']
        return int(result['value']['value'])

    def show_chat(self, member):
        if not member.page.locator('#chat-panel').is_visible():
            member.page.get_by_role('button', name='Chat', exact=True).first.click()

    def breath(self):
        """The dragon breathes on both heroes: each one rolls the save, the use is spent."""
        gm, sheet = self.gm, self.gm.open(self.actors['Dragão Vermelho'])
        self.shot(sheet, 'dragon')
        sheet.locator('.od2-line-name', has_text='Baforada').click()
        damage = gm.heard('Damage · Baforada')
        assert damage['text'] == 'Damage · Baforada · JPD ½', damage
        gm.close_windows()
        self.show_chat(gm)
        gm.page.locator(f'article[data-message-id="{damage["id"]}"] .od2-chat-actions button').click()
        window, total, before = gm.modal(), self.total(damage), {name: self.hp(name) for name in ('Bruna', 'Ciro')}
        expected = {}
        for name in before:
            row = window.locator('.od2-target-row').filter(has_text=name)
            row.get_by_role('button', name='JPD').click()
            expect(row.locator('input[type=checkbox]')).to_be_checked(timeout=15000)
            expected[name] = total if row.locator('select').input_value() == '1' else total // 2
        self.shot(window, 'breath')
        window.locator('button[type=submit]').click()
        for name, taken in expected.items():
            until(gm.page, 'async a=>{const s=await window.gravewright.actors.sheet(a[0],{tokenId:a[1]});return s.data.bars.bar_1.value===a[2];}', [self.actors[name], self.tokens[name], max(0, before[name] - taken)])
        gm.close_windows()

    def initiative(self):
        gm = self.gm
        gm.page.get_by_role('button', name='Combat', exact=True).first.click()
        panel = gm.page.locator('.od2-combat').first
        expect(panel).to_be_visible(timeout=20000)
        for name in self.actors:
            gm.js('await g.combat.add({sceneId:args.scene,tokenId:args.token,version:(await g.combat.state({sceneId:args.scene})).version});', {'scene': self.gm.seed['scene'], 'token': self.tokens[name]})
        expect(panel.locator('.gw-combat-combatant')).to_have_count(5, timeout=15000)
        panel.locator('[data-od2-combat-action="initiative/roll-all"]').click()
        until(gm.page, "async s=>{const c=(await window.gravewright.combat.state({sceneId:s})).combatants;return c.length===5&&c.every(e=>typeof e.initiative==='number');}", self.gm.seed['scene'], timeout=40000)
        state = gm.js('return (await g.combat.state({sceneId:args})).combatants.map(e=>[e.name,e.initiative]);', self.gm.seed['scene'])
        assert all(value == .5 for name, value in state if name in ('Orc', 'Dragão Vermelho')), state
        assert dict(map(tuple, state))['Zumbi'] == -20, state
        assert all(value != .5 for name, value in state if name in ('Bruna', 'Ciro')), state
        panel.locator('[data-od2-combat-action=start]').click()
        expect(panel.locator('[data-od2-combat-action="turn/next"]')).to_be_enabled(timeout=20000)
        expect(panel.locator('.od2-combat-group')).not_to_have_count(0)
        self.shot(panel, 'tracker')
        self.gm.write(self.actors['Ciro'], "data.effects=[{id:'e1',name:'Escudo Arcano',type:'effect',enabled:true,data:{armorBonus:2,rounds:1}}]", self.tokens['Ciro'])
        for _ in range(6):
            panel.locator('[data-od2-combat-action="turn/next"]').click()
            expect(panel).not_to_have_attribute('aria-busy', 'true')
            gm.page.wait_for_timeout(500)
            expect(panel.locator('[data-od2-combat-action="turn/next"]')).to_be_enabled(timeout=20000)
        effect = self.sheet('Ciro')['effects']
        assert not effect or effect[0]['enabled'] is False, effect

    def spell(self):
        """The mage memorizes, casts and spends the copy."""
        page = self.mage
        self.gm.write(self.actors['Ciro'], 'data.bars.bar_1.value=data.bars.bar_1.max;data.dying={active:false,rounds:0,dead:false}', self.tokens['Ciro'])
        sheet = page.open(self.actors['Ciro'])
        sheet.locator('[data-od2-tab=spells]').click()
        sheet.get_by_role('button', name='Memorize · Mísseis Mágicos').click()
        expect(sheet.locator('.od2-group').first).to_contain_text('Mísseis Mágicos')
        self.shot(sheet, 'spells')
        sheet.locator('[data-od2-tab=main]').click()
        sheet.locator('.od2-line-name', has_text='Mísseis Mágicos').click()
        window = page.modal()
        window.locator('button[type=submit]').click()
        expect(window.locator('.od2-cast-line')).not_to_have_count(0, timeout=15000)
        self.shot(window, 'cast')
        window.locator('.od2-cast-line .od2-primary').first.click()
        page.heard('Damage · Mísseis')
        assert self.sheet('Ciro')['memorized'][0]['used'] is True
        page.close_windows()

    def area(self):
        """A fireball is aimed on the map; whoever is inside comes marked in the damage window."""
        page, gm = self.mage, self.gm
        gm.write(self.actors['Ciro'], "data.memorized=[{id:'bola',spellId:'spell-bola-de-fogo',circle:3,used:false}]", self.tokens['Ciro'])
        sheet = page.open(self.actors['Ciro'])
        sheet.locator('.od2-line-name', has_text='Bola de Fogo').first.click()
        window = page.modal()
        window.locator('button[type=submit]').click()
        window.get_by_role('button', name='Place area').click()
        layer = page.page.locator('.od2-area')
        expect(layer).to_be_visible(timeout=15000)
        page.page.keyboard.press('ArrowRight')
        page.page.keyboard.press('ArrowRight')
        self.shot(page.page, 'area')
        page.page.keyboard.press('Enter')
        expect(layer).to_have_count(0, timeout=15000)
        window = page.modal()
        window.locator('.od2-cast-line .od2-primary').click()
        damage = page.heard('Damage · Bola')
        assert damage['roll']['expression'].replace(' ', '') == 'max(1,5d6)', damage
        page.close_windows()
        gm.heard('Damage · Bola')
        self.show_chat(gm)
        gm.page.locator(f'article[data-message-id="{damage["id"]}"] .od2-chat-actions button').click()
        window = gm.modal()
        expect(window.locator('.od2-target-row input[type=checkbox]:checked')).not_to_have_count(0, timeout=15000)
        rows = {row.locator('label').first.inner_text(): row.locator('input[type=checkbox]').is_checked() for row in window.locator('.od2-target-row').all()}
        layers = gm.js('return (await g.maps.layers({mapId:args})).markers.map(m=>[m.title,m.origin,m.length]);', self.gm.seed['scene'])
        self.shot(window, 'area-apply')
        gm.close_windows()
        assert layers and any(rows.values()) and not all(rows.values()), (rows, layers)
        return rows

    def dying(self):
        """At 0 hit points the round ends with a test; healing brings the hero back, death leaves the marker."""
        self.gm.write(self.actors['Bruna'], 'data.bars.bar_1.value=1', self.tokens['Bruna'])
        page, sheet = self.fighter, self.fighter.open(self.actors['Bruna'])
        sheet.locator('[data-od2-key=hp]').click()
        sheet.locator('.od2-hp input').fill('-5')
        sheet.locator('.od2-hp input').press('Enter')
        expect(sheet.locator('[data-od2-key=agonize]')).to_be_visible()
        self.shot(sheet, 'dying')
        for _ in range(12):
            until(self.gm.page, 'async a=>{const s=await window.gravewright.actors.sheet(a[0],{tokenId:a[1]});return s.data.bars.bar_1.value<=0;}', [self.actors['Bruna'], self.tokens['Bruna']])
            if not sheet.locator('[data-od2-key=agonize]').count():
                break
            before = self.sheet('Bruna')['dying']
            sheet.locator('[data-od2-key=agonize]').click()
            until(self.gm.page, 'async a=>{const s=await window.gravewright.actors.sheet(a[0],{tokenId:a[1]});return JSON.stringify(s.data.dying)!==a[2];}', [self.actors['Bruna'], self.tokens['Bruna'], json.dumps(before, separators=(',', ':'))])
        final = self.sheet('Bruna')
        if final['dying']['dead']:
            until(self.gm.page, 'async a=>(await window.gravewright.tokens.state({mapId:a[0]})).tokens.find(t=>t.id===a[1]).deathMarker!=null', [self.gm.seed['scene'], self.tokens['Bruna']], timeout=30000)
        page.close_windows()
        return final['dying']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed', type=Path, required=True)
    parser.add_argument('--shots', type=Path)
    parser.add_argument('--only')
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**CHROMIUM)
        fight = Fight(browser, json.loads(args.seed.read_text(encoding='utf-8')), args.shots)
        report = {}
        for step in args.only.split(',') if args.only else ('attack', 'breath', 'spell', 'area', 'initiative', 'dying'):
            try:
                report[step] = getattr(fight, step)() or 'ok'
            except Exception:
                if args.shots:
                    for member in (fight.gm, fight.fighter, fight.mage):
                        member.page.screenshot(path=str(args.shots / f'failed-{step}-{member.who}.png'))
                raise
        errors = {member.who: member.errors for member in (fight.gm, fight.fighter, fight.mage) if member.errors}
        assert not errors, errors
        browser.close()
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()
