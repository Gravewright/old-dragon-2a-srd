"""Every screen in Portuguese and Spanish, on a computer and on a phone: nothing cut, nothing left in English."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from combat import hero, owned
from table import CHROMIUM, DESKTOP, LOCALES, PHONE, Member

# Text that a box hides, and text smaller than the interface allows.
CUT = '''root=>{const found=[],view=root.ownerDocument.defaultView;for(const node of root.querySelectorAll('*')){
  const own=[...node.childNodes].filter(n=>n.nodeType===3&&n.textContent.trim()).map(n=>n.textContent.trim()).join(' ');if(!own)continue;
  const style=view.getComputedStyle(node),box=node.getBoundingClientRect();if(box.width<2||style.visibility==='hidden')continue;
  if(style.overflowX!=='visible'&&node.scrollWidth>node.clientWidth+1&&!['auto','scroll'].includes(style.overflowX))found.push(['cut',own.slice(0,60)]);
  if(parseFloat(style.fontSize)<12)found.push(['small',own.slice(0,60),style.fontSize]);}
  if(root.scrollWidth>root.clientWidth+1)found.push(['wide',root.className,root.scrollWidth,root.clientWidth]);return found;}'''
# Words the languages share with English, and names of the rules.
SAME = lambda locale: {value for key, value in LOCALES['en'].items() if LOCALES[locale][key] != value and value not in LOCALES[locale].values() and len(value) > 3}


class Reader:
    def __init__(self, member, shots, label):
        self.member, self.shots, self.label, self.found = member, shots, label, []

    def look(self, target, name):
        for problem in target.evaluate(CUT):
            self.found.append([name, *problem])
        english = SAME(self.member.locale)
        for line in {line.strip() for line in target.inner_text().splitlines()} & english:
            self.found.append([name, 'english', line])
        if self.shots:
            self.shots.mkdir(parents=True, exist_ok=True)
            target.screenshot(path=str(self.shots / f'{self.label}-{name}.png'))


def visit(member, actors, view):
    page = member.page
    sheet = member.open(actors['hero'])
    for tab in ('main', 'spells', 'inventory', 'features', 'effects', 'notes'):
        sheet.locator(f'[data-od2-tab={tab}]').click()
        view.look(sheet, f'hero-{tab}')
    sheet.locator('[data-od2-key=mode]').click()
    for tab in ('inventory', 'notes', 'main'):
        sheet.locator(f'[data-od2-tab={tab}]').click()
        view.look(sheet, f'hero-{tab}-edit')
    for key, name in (('adjust', 'adjust'), ('token', 'token'), ('day', 'day')):
        sheet.locator(f'[data-od2-key={key}]').click()
        expect(member.modal().locator('.od2-modal-body > *').first).to_be_visible()
        page.wait_for_timeout(500)
        view.look(member.modal(), name)
        member.modal().locator('.od2-close').click()
    sheet.locator('[data-od2-key=mode]').click()
    for row, name in (('Espada Longa', 'attack'), ('Mísseis Mágicos', 'cast')):
        sheet.locator('.od2-line-name', has_text=row).first.click()
        expect(member.modal()).to_be_visible()
        view.look(member.modal(), name)
        member.modal().locator('.od2-close').click()
    member.close_windows()
    sheet = member.open(actors['new'])
    sheet.locator('[data-od2-key=create]').click()
    window = member.modal()
    expect(window.locator('.od2-steps')).to_be_visible(timeout=20000)
    view.look(window, 'create-abilities')
    window.locator('.od2-builder-panel .od2-primary').click()
    expect(window.locator('.od2-six')).to_be_visible()
    window.locator('.od2-builder-foot .od2-primary').click()
    view.look(window, 'create-origin')
    member.close_windows()
    books = member.settings()
    page.wait_for_timeout(400)
    view.look(books, 'books')
    books.locator('.od2-close').click()
    member.close_house()
    if member.who == 'gm':
        scene = member.seed['scene']
        for index, name in enumerate(('hero', 'monster')):
            token = member.place(actors[name], 2 + index * 3, 3)
            member.js('await g.combat.add({sceneId:args.scene,tokenId:args.token,version:(await g.combat.state({sceneId:args.scene})).version});', {'scene': scene, 'token': token})
        member.page.evaluate("()=>document.querySelector('[data-native-directory-toggle=combat],[data-panel-toggle=combat]')?.click()")
        panel = page.locator('.od2-combat').first
        expect(panel).to_be_visible(timeout=20000)
        panel.locator('[data-od2-combat-action="initiative/roll-all"]').click()
        expect(panel.locator('.od2-combat-group').first).to_be_visible(timeout=30000)
        view.look(panel, 'tracker')
        member.js('const state=await g.combat.state({sceneId:args});for(const row of state.combatants)await g.combat.remove({sceneId:args,id:row.id,version:(await g.combat.state({sceneId:args})).version}).catch(()=>{});', scene)
        sheet = member.open(actors['monster'])
        view.look(sheet, 'monster')
        sheet.locator('[data-od2-key=mode]').click()
        view.look(sheet, 'monster-edit')
        member.close_windows()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed', type=Path, required=True)
    parser.add_argument('--locale', required=True)
    parser.add_argument('--phone', action='store_true')
    parser.add_argument('--shots', type=Path)
    args = parser.parse_args()
    seed = json.loads(args.seed.read_text(encoding='utf-8'))
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**CHROMIUM)
        gm = Member(browser, seed, 'gm', PHONE if args.phone else DESKTOP)
        actors = {'hero': gm.create('Astrid Vento-do-Norte', data=hero('Elfo', 'Mago', 5, [owned('Espada Longa', 'weapon', equipped=True), owned('Armadura de Couro', 'armor')], [owned('Mísseis Mágicos', 'spell'), owned('Bola de Fogo', 'spell')], memorized=[{'id': 'm1', 'spellId': owned('Mísseis Mágicos', 'spell')['id'], 'circle': 1, 'used': False}])),
                  'new': gm.create('Novo'), 'monster': gm.bring('Dragão Vermelho')}
        gm.speak(args.locale)
        view = Reader(gm, args.shots, f'{args.locale}{"-phone" if args.phone else ""}')
        try:
            visit(gm, actors, view)
        except Exception:
            gm.page.screenshot(path=str((args.shots or Path('.')) / f'failed-{view.label}.png'))
            raise
        finally:
            for actor in actors.values():
                gm.js('const a=(await g.actors.state()).actors.find(row=>row.id===args);if(a)await g.actors.delete({id:a.id,version:a.version});', actor)
            print(json.dumps({'found': view.found, 'errors': gm.errors[:5]}, ensure_ascii=False, indent=1))
        browser.close()


if __name__ == '__main__':
    main()
