"""Everything a sheet does outside a fight: creation, levels, documents, images and permissions."""
import argparse
import base64
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from combat import hero, owned
from table import CHROMIUM, DESKTOP, PHONE, Member
from waiting import until

PIXEL = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqkL4KAcT9GO0U4BxoAAAAAElFTkSuQmCC')


class Sheets:
    def __init__(self, browser, seed, shots=None, device=DESKTOP):
        self.browser, self.seed, self.shots = browser, seed, Path(shots) if shots else None
        self.gm, self.player = Member(browser, seed, 'gm'), Member(browser, seed, 'player', device)
        self.members = [self.gm, self.player]

    def shot(self, target, name):
        if self.shots:
            self.shots.mkdir(parents=True, exist_ok=True)
            target.screenshot(path=str(self.shots / f'{name}.png'))

    def make(self, member, actor, race, cls, spec=None):
        """Go through every step of the creation window."""
        sheet, page = member.open(actor), member.page
        sheet.locator('[data-od2-key=create]').click()
        window = member.modal()
        steps = window.locator('.od2-steps')
        expect(steps).to_be_visible(timeout=20000)
        following = window.locator('.od2-builder-foot .od2-primary')
        window.locator('.od2-builder-panel .od2-primary').click()
        expect(window.locator('.od2-six')).to_be_visible()
        following.click()
        window.get_by_label('Race', exact=True).select_option(label=race)
        window.get_by_label('Class', exact=True).select_option(label=cls)
        if spec:
            window.get_by_label('Specialization', exact=True).select_option(label=spec)
        self.shot(window, f'create-{cls}-origin')
        for _ in range(6):
            if window.locator('.od2-shop').count() or window.locator('.od2-steps [aria-current=step]').inner_text() == member.t('step.gear'):
                break
            group = window.locator('.od2-builder-panel fieldset')
            free = group.locator('input[type=checkbox]:not(:checked):not(:disabled)')
            for _ in range(3):
                if free.count():
                    free.first.check()
            self.shot(window, f'create-{cls}-{window.locator(".od2-steps [aria-current=step]").inner_text().lower()}')
            following.click()
        window.locator('.od2-builder-panel .od2-primary').click()
        expect(window.locator('.od2-shop').first).to_be_visible()
        window.locator('input[type=search]').fill('Adaga')
        window.get_by_role('button', name='Add Adaga', exact=True).click()
        following.click()
        expect(window).to_have_count(0, timeout=20000)
        until(self.gm.page, 'async id=>!!(await window.gravewright.actors.sheet(id)).data.build?.class', actor)
        return sheet

    def create(self):
        report = {}
        for member, race, cls, spec in ((self.player, 'Anão', 'Clérigo', None), (self.player, 'Halfling', 'Ladrão', 'Bardo'), (self.gm, 'Elfo', 'Mago', 'Ilusionista')):
            name = spec or cls
            actor = self.gm.create(name, owner='player')
            sheet = self.make(member, actor, race, cls, spec)
            data = self.gm.data(actor)
            assert data['build']['class']['name'] == cls and data['build']['race']['name'] == race, data['build']
            assert any(row['name'] == 'Adaga' for row in data['items']), data['items']
            assert data['bars']['bar_1']['value'] == data['bars']['bar_1']['max'] >= 1
            report[name] = {'hp': data['bars']['bar_1']['max'], 'spells': len(data['spells'])}
            self.shot(sheet, f'made-{name}')
            if sheet.locator('[data-od2-tab=spells]').count():
                sheet.locator('[data-od2-tab=spells]').click()
                self.shot(sheet, f'made-{name}-spells')
            member.close_windows()
        return report

    def level(self):
        """Experience opens the next level; the die is rolled once and new abilities are shown."""
        actor = self.gm.create('Nilo', data=hero('Humano', 'Clérigo', 2, [], [owned('Curar Ferimentos', 'spell')]), owner='player')
        sheet = self.player.open(actor)
        expect(sheet.locator('[data-od2-key=level]')).to_be_disabled()
        sheet.locator('[data-od2-key=xp]').click()
        field = sheet.locator('.od2-frame input:focus')
        field.fill('+200000')
        field.press('Enter')
        expect(sheet.locator('[data-od2-key=level]')).to_be_enabled()
        sheet.locator('[data-od2-key=level]').click()
        window = self.player.modal()
        finish = window.locator('button[type=submit]')
        expect(finish).to_be_disabled()
        window.get_by_role('button', name='Roll 1d8').click()
        expect(finish).to_be_enabled(timeout=15000)
        self.shot(window, 'level')
        finish.click()
        expect(window).to_have_count(0, timeout=15000)
        until(self.gm.page, 'async id=>(await window.gravewright.actors.sheet(id)).data.level===3', actor)
        rolls = self.gm.data(actor)['hpRolls']
        assert len(rolls) == 3 and 1 <= rolls[2] <= 8, rolls
        self.player.close_windows()

    def documents(self):
        """The search window, a document dropped on the sheet, and each kind of document opened by itself."""
        actor = self.gm.create('Tina', data=hero('Humano', 'Guerreiro', 1), owner='player')
        sheet = self.player.open(actor)
        sheet.locator('[data-od2-tab=inventory]').click()
        sheet.locator('[data-od2-key=add]').click()
        window = self.player.modal()
        window.locator('input[type=search]').fill('machado')
        self.shot(window, 'picker')
        window.locator('.od2-shop .od2-button').first.click()
        until(self.gm.page, 'async id=>(await window.gravewright.actors.sheet(id)).data.items.length===1', actor)
        self.player.close_windows()
        sheet = self.gm.open(actor)
        reference = self.gm.js('''const {packs}=await g.compendiums.state();for(const pack of packs)for(const entry of pack.entries)if(entry.name==='Cota de Malha')return {packId:pack.id,id:entry.id,kind:entry.kind};''')
        transfer = self.gm.page.evaluate_handle('''ref=>{const data=new DataTransfer();data.setData('application/x-gravewright-compendium',JSON.stringify(ref));return data;}''', {'campaign': self.seed['campaign'], **reference})
        sheet.dispatch_event('drop', {'dataTransfer': transfer})
        until(self.gm.page, "async id=>(await window.gravewright.actors.sheet(id)).data.items.some(row=>row.name==='Cota de Malha')", actor)
        sheet.locator('[data-od2-tab=inventory]').click()
        sheet.locator('[data-od2-key=mode]').click()
        self.shot(sheet, 'inventory-edit')
        sheet.get_by_role('button', name='Edit · Cota de Malha').click()
        self.shot(self.gm.modal(), 'item-window')
        self.gm.close_windows()

    def items(self):
        gm = self.gm
        for name in ('Espada Longa', 'Bola de Fogo', 'Mago', 'Elfo', 'Necromante'):
            item = gm.bring(name, 'item')
            gm.page.wait_for_timeout(300)
            gm.page.evaluate('id=>window.gravewrightItems.open(id)', item)
            sheet = gm.page.locator('.od2-item-sheet').last
            expect(sheet.locator('.od2-frame')).to_be_visible(timeout=20000)
            self.shot(sheet, f'doc-{name}')
            sheet.locator('[data-od2-key=mode]').click()
            self.shot(sheet, f'doc-{name}-edit')
            gm.page.wait_for_timeout(500)
            gm.page.locator('.item-sheet').get_by_role('button', name='Close').last.click()

    def monster(self):
        actor = self.gm.bring('Orc')
        sheet = self.gm.open(actor)
        sheet.locator('[data-od2-key=mode]').click()
        self.shot(sheet, 'monster-edit')
        sheet.get_by_label('AC', exact=True).fill('15')
        sheet.get_by_label('AC', exact=True).press('Tab')
        until(self.gm.page, 'async id=>(await window.gravewright.actors.sheet(id)).data.ac===15', actor)
        sheet.locator('[data-od2-key=mode]').click()
        sheet.locator('[data-od2-key=reaction]').click()
        self.gm.modal().locator('button[type=submit]').click()
        self.gm.heard('Reaction')
        self.gm.close_windows()

    def chance(self):
        """Stealth is rolled by the game master in secret; climbing is open. The text of a talent opens from its menu."""
        actor = self.gm.create('Zeca', data=hero('Humano', 'Ladrão', 1), owner='player')
        for member, name, seen in ((self.gm, 'furtividade', 'gm'), (self.player, 'escalar', 'public')):
            sheet = member.open(actor)
            sheet.locator(f'[data-od2-chance={name}]').click()
            window = member.modal()
            assert window.get_by_label('Who sees it', exact=True).input_value() == seen, name
            window.locator('button[type=submit]').click()
            expect(window).to_have_count(0, timeout=15000)
        assert self.gm.heard('Stealth')['roll']['secret'] is True
        assert self.player.heard('Climb')['roll']['secret'] is False
        assert not self.player.page.evaluate("()=>window.heard.some(m=>(m.text||'').startsWith('Stealth'))"), 'a secret roll reached the player'
        sheet.locator('[data-od2-chance=punga]').click(button='right')
        self.player.page.locator('[data-od2-menu=read]').click()
        self.shot(self.player.modal(), 'talent')
        self.player.close_windows()

    def token(self):
        actor = self.gm.create('Vera', data=hero('Elfo', 'Ladrão', 2), owner='player')
        sheet = self.player.open(actor)
        sheet.locator('[data-od2-key=mode]').click()
        sheet.locator('[data-od2-key=token]').click()
        window = self.player.modal()
        window.locator('input[type=file]').first.set_input_files({'name': 'vera.png', 'mimeType': 'image/png', 'buffer': PIXEL})
        expect(window.locator('.od2-portrait-preview')).to_be_visible(timeout=20000)
        self.shot(window, 'token')
        window.locator('.od2-close').click()
        expect(sheet.locator('.od2-portrait img, img.od2-portrait')).to_have_count(1)
        sheet.locator('[data-od2-key=adjust]').click()
        window = self.player.modal()
        window.get_by_label('Strength', exact=True).fill('18')
        window.get_by_label('Strength', exact=True).press('Tab')
        until(self.gm.page, 'async id=>(await window.gravewright.actors.sheet(id)).data.abilities.str===18', actor)
        self.player.close_windows()

    def day(self):
        """A new day gives hit points and the used spells back."""
        data = hero('Humano', 'Clérigo', 3, [], [owned('Curar Ferimentos', 'spell')])
        data['bars']['bar_1']['value'] = 5
        data['effects'] = [{'id': 'e1', 'name': 'Bênção', 'type': 'effect', 'enabled': True, 'data': {'saveBonus': 1, 'rounds': 3}}]
        actor = self.gm.create('Rui', data=data, owner='player')
        sheet = self.player.open(actor)
        sheet.locator('[data-od2-key=day]').click()
        window = self.player.modal()
        window.locator('select').select_option('full')
        self.shot(window, 'day')
        window.locator('button[type=submit]').click()
        expect(window).to_have_count(0, timeout=15000)
        value = self.gm.data(actor)['bars']['bar_1']['value']
        assert 7 <= value <= 9, value
        sheet.locator('[data-od2-tab=effects]').click()
        self.shot(sheet, 'effects')
        self.player.close_windows()

    def reader(self):
        """Somebody who may only look finds no control that writes."""
        actor = self.gm.create('Olga', data=hero('Humano', 'Guerreiro', 2, [owned('Adaga', 'weapon', equipped=True)]))
        self.gm.js("await g.actors.setPermissions({id:args.a,permissions:{[args.u]:'read'}});", {'a': actor, 'u': self.seed['users']['player']})
        sheet = self.player.open(actor)
        expect(sheet.locator('[data-od2-key=mode]')).to_be_disabled()
        expect(sheet.locator('[data-od2-key=day]')).to_be_disabled()
        self.shot(sheet, 'reader')
        self.player.close_windows()


STEPS = ('create', 'level', 'documents', 'items', 'monster', 'chance', 'token', 'day', 'reader')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed', type=Path, required=True)
    parser.add_argument('--shots', type=Path)
    parser.add_argument('--only')
    parser.add_argument('--phone', action='store_true')
    args = parser.parse_args()
    failed = {}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**CHROMIUM)
        table = Sheets(browser, json.loads(args.seed.read_text(encoding='utf-8')), args.shots, PHONE if args.phone else DESKTOP)
        for step in args.only.split(',') if args.only else STEPS:
            try:
                print(step, getattr(table, step)() or 'ok', flush=True)
            except Exception as error:  # Every step has its own characters: the next one still tells something.
                failed[step] = str(error)[:1200]
                for member in table.members:
                    table.shot(member.page, f'failed-{step}-{member.who}')
                    member.page.reload()
                    member.enter()
        errors = [line for member in table.members for line in member.errors]
        browser.close()
    if failed or errors:
        raise SystemExit(json.dumps({'failed': failed, 'errors': errors[:10]}, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
