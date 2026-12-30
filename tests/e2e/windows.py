"""The windows of the system on the table: settings, the sheet from the turn order, busy windows and chat after a reload."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from combat import hero, owned
from table import CHROMIUM, Member
from waiting import close_window, until

WRITES = '**/api/**'


def settings(gm, player):
    books = player.settings()
    expect(books.locator('button[type=submit]')).to_be_disabled()
    close_window(books)
    player.close_house()
    books = gm.settings()
    books.locator('.od2-character-source input').first.uncheck()
    books.locator('button[type=submit]').click()
    expect(books).to_have_count(0)
    gm.page.reload()
    gm.enter()
    books = gm.settings()
    mark = books.locator('.od2-character-source input').first
    expect(mark).not_to_be_checked()
    mark.check()
    books.locator('button[type=submit]').click()
    expect(books).to_have_count(0)
    gm.close_house()


def tracker(gm, actor):
    """The sheet of a token opens in its own window, beside the panel."""
    scene, token = gm.seed['scene'], gm.place(actor, 4, 4)
    gm.js('await g.combat.add({sceneId:args.scene,tokenId:args.token,version:(await g.combat.state({sceneId:args.scene})).version});', {'scene': scene, 'token': token})
    gm.page.evaluate("()=>document.querySelector('[data-native-directory-toggle=combat],[data-panel-toggle=combat]')?.click()")
    row = gm.page.locator(f'.od2-combat [data-od2-token-id="{token}"]')
    row.locator('.gw-combat-menu__trigger').click()
    menu = gm.page.locator('.od2-combat-menu')
    box = menu.bounding_box()
    assert box and box['x'] >= 0 and box['y'] > 40, box
    menu.locator('[data-od2-combat-action="token/sheet"]').click()
    expect(gm.page.locator('.od2-sheet .od2-frame')).to_be_visible(timeout=20000)
    size = gm.page.locator('.gw-window').filter(has=gm.page.locator('.od2-sheet')).last.bounding_box()
    assert abs(size['width'] - 840) < 3 and abs(size['height'] - 720) < 3, size
    row.locator('[data-od2-resource-slot=bar_1]').click()
    gm.modal().locator('input').fill('7')
    gm.modal().locator('button[type=submit]').click()
    until(gm.page, 'async a=>(await window.gravewright.actors.sheet(a[0],{tokenId:a[1]})).data.bars.bar_1.value===7', [actor, token])
    expect(gm.page.locator('.od2-sheet [data-od2-hp]')).to_contain_text('7 /')
    gm.close_windows()


def busy(player, gm, actor):
    """What was typed is saved before its window closes; a refused save keeps the window open."""
    page, sheet = player.page, player.open(actor)
    sheet.locator('[data-od2-key=mode]').click()
    sheet.locator('[data-od2-key=adjust]').click()
    window = player.modal()
    page.route(WRITES, lambda route: route.abort() if route.request.method == 'POST' and '"data"' in (route.request.post_data or '') else route.continue_())
    window.get_by_label('Strength', exact=True).fill('17')
    close_window(window)
    page.wait_for_timeout(1200)
    expect(window).to_be_visible()
    page.unroute(WRITES)
    close_window(window)
    expect(window).to_have_count(0, timeout=15000)
    until(gm.page, 'async id=>(await window.gravewright.actors.sheet(id)).data.abilities.str===17', actor)
    player.close_windows()


def chat(player, actor):
    """The outcome of an old roll is still under its message after a reload."""
    sheet = player.open(actor)
    sheet.locator('[data-od2-chance=escalar]').click()
    player.modal().locator('button[type=submit]').click()
    message = player.heard('Climb')
    player.close_windows()
    player.page.reload()
    player.enter()
    article = player.page.locator(f'article[data-message-id="{message["id"]}"]')
    expect(article.locator('.od2-chat-outcome')).to_have_count(1, timeout=15000)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed', type=Path, required=True)
    parser.add_argument('--shots', type=Path)
    parser.add_argument('--only')
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**CHROMIUM)
        seed = json.loads(args.seed.read_text(encoding='utf-8'))
        gm, player = Member(browser, seed, 'gm'), Member(browser, seed, 'player')
        actor = gm.create('Zeca', data=hero('Humano', 'Ladrão', 2, [owned('Adaga', 'weapon', equipped=True)]), owner='player')
        for name, run in (('settings', lambda: settings(gm, player)), ('tracker', lambda: tracker(gm, actor)), ('busy', lambda: busy(player, gm, actor)), ('chat', lambda: chat(player, actor))):
            if args.only and name not in args.only.split(','):
                continue
            try:
                run()
            except Exception:
                if args.shots:
                    args.shots.mkdir(parents=True, exist_ok=True)
                    for member in (gm, player):
                        member.page.screenshot(path=str(args.shots / f'failed-{name}-{member.who}.png'))
                raise
            print(name, 'ok', flush=True)
        errors = [line for member in (gm, player) for line in member.errors if 'net::ERR_FAILED' not in line]
        browser.close()
    if errors:
        raise SystemExit(json.dumps(errors[:10], ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
