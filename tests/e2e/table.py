"""One disposable table: sign in, talk to its API and open its sheets."""
import json
import os
from pathlib import Path

from playwright.sync_api import expect

from waiting import keep_entry_closed, until

ROOT = Path(__file__).resolve().parents[2]
SYSTEM = 'gravewright.old-dragon-2'
LOCALES = {path.stem: json.loads(path.read_text(encoding='utf-8')) for path in (ROOT / 'locales').glob('*.json')}
CHROMIUM = {'args': ['--no-sandbox'], **({'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {})}
DESKTOP, PHONE = {'viewport': {'width': 1500, 'height': 1000}}, {'viewport': {'width': 390, 'height': 844}, 'has_touch': True, 'is_mobile': True, 'device_scale_factor': 2}


class Member:
    """The browser of one person at the table."""

    def __init__(self, browser, seed, who, device=DESKTOP):
        self.seed, self.who, self.errors, self.locale = seed, who, [], 'en'
        self.context = browser.new_context(**device)
        self.context.add_cookies([{**seed['sessions'][who], 'url': seed['base']}])
        self.page = self.context.new_page()
        self.page.set_default_timeout(12000)
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.on('console', lambda line: self.errors.append(line.text) if line.type == 'error' and 'Failed to load resource' not in line.text else None)
        keep_entry_closed(self.page)
        self.enter()

    def enter(self):
        self.page.goto(self.seed['base'] + '/game/' + self.seed['campaign'])
        self.page.wait_for_function('!!window.gravewright && !!window.gravewrightActors')
        self.page.wait_for_selector('[data-onboarding-ready=true]')
        self.page.evaluate("()=>{window.heard=[];window.gravewright.events.on('chat.message',event=>window.heard.push(event.message||event));}")

    def heard(self, word):
        """Wait for the newest chat message whose text starts with this word."""
        until(self.page, 'word=>window.heard.some(m=>(m.text||"").startsWith(word))', word)
        return self.page.evaluate('word=>window.heard.filter(m=>(m.text||"").startsWith(word)).at(-1)', word)

    def t(self, key, **values):
        text = LOCALES[self.locale][key]
        for name, value in values.items():
            text = text.replace('{' + name + '}', str(value))
        return text

    def speak(self, locale):
        """Change the language of the account, the way its menu does, and come back to the table."""
        status = self.page.evaluate('''async ({locale,next})=>{
          const csrf=await (await fetch(document.querySelector('meta[name=gravewright-csrf-url]')?.content||'/__gravewright/csrf',{credentials:'same-origin'})).json();
          const response=await fetch('/inside/language',{method:'POST',credentials:'same-origin',headers:{Accept:'application/json',[csrf.header]:csrf.token,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({locale,next})});
          return response.status;}''', {'locale': locale, 'next': '/game/' + self.seed['campaign']})
        assert status == 200, status
        self.enter()
        self.page.wait_for_function('locale=>window.gravewright.i18n.locale===locale', arg=locale)
        self.locale = locale

    def js(self, body, args=None):
        return self.page.evaluate('async args=>{const g=window.gravewright;' + body + '}', args)

    def create(self, name, kind='character', data=None, owner=None):
        return self.js('''const made=await g.actors.create({name:args.name,type:args.kind,data:args.data||{}}),id=made.id||made.actor?.id;
          if(args.owner)await g.actors.setPermissions({actorId:id,userId:args.owner,permission:'owner'}).catch(async()=>g.actors.setPermissions({id,permissions:{[args.owner]:'owner'}}));return id;''',
                       {'name': name, 'kind': kind, 'data': data, 'owner': self.seed['users'].get(owner) if owner else None})

    def bring(self, name, kind='actor'):
        """Import one compendium entry and answer its new identifier."""
        return self.js('''const {packs}=await g.compendiums.state();
          for(const pack of packs)for(const entry of pack.entries)if(entry.kind===args.kind&&entry.name===args.name)return (await g.compendiums.import({packId:pack.id,id:entry.id})).id;
          throw Error('missing '+args.name);''', {'name': name, 'kind': kind})

    def place(self, actor, x, y):
        return self.js('const r=await g.tokens.place({mapId:args.scene,actorId:args.actor,gridX:args.x,gridY:args.y});return r.createdIds[0];', {'scene': self.seed['scene'], 'actor': actor, 'x': x, 'y': y})

    def data(self, actor, token=None):
        return self.js('return (await g.actors.sheet(args.actor,args.token?{tokenId:args.token}:{})).data;', {'actor': actor, 'token': token})

    def write(self, actor, body, token=None):
        """Change a sheet from outside its window."""
        return self.js('''const view=await g.actors.sheet(args.actor,args.token?{tokenId:args.token}:{}),data=view.data;(new Function('data',args.body))(data);
          await g.actors.saveSheet({actorId:args.actor,tokenId:args.token,name:view.name,version:view.version,sheetVersion:view.sheetVersion,data});''', {'actor': actor, 'token': token, 'body': body})

    def open(self, actor):
        # A sheet opened before the directory knows the actor has no system to draw it.
        until(self.page, "async id=>(await window.gravewright.actors.state()).actors.some(row=>row.id===id)", actor)
        self.page.wait_for_timeout(300)
        self.page.evaluate('id=>window.gravewrightActors.open(id)', actor)
        sheet = self.page.locator('.actor-directory__sheet .od2-sheet').last
        expect(sheet.locator('.od2-frame')).to_be_visible(timeout=20000)
        return sheet

    def modal(self):
        return self.page.locator('.od2-modal').last

    def close_windows(self):
        for selector in ('.od2-modal .od2-close', '.actor-directory__sheet [data-window=close]'):
            for button in reversed(self.page.locator(selector).all()):
                button.click()

    def settings(self):
        if not self.page.locator('.house-menu').is_visible():
            self.page.locator('.game-menubar__logo').click()
        self.page.locator('[data-house-section=system]').click()
        self.page.locator(f'[data-module-customize="{SYSTEM}"]').click()
        modal = self.page.locator('.od2-modal').filter(has=self.page.locator('.od2-character-sources'))
        expect(modal).to_be_visible(timeout=30000)
        return modal

    def close_house(self):
        if self.page.locator('.house-menu').is_visible():
            self.page.locator('.house-menu__close').click()
