import {ABILITIES,SAVES,COINS,WEAPON_GROUPS,abilityScore,ammoFor,byLevel,castMemorized,clamp,derive,gainXp,isExclusive,itemLoad,levelOf,list,maxLevel,memorize,modifier,newDay,numeric,object,revive,signed,spellCircle,spellCircles,talentPoints,validDice,weaponAttack,weaponKind,whole} from './rules.js';
import {FIELDS,shownValue} from './item-sheet.js';
import {createSheetParts,applyAmount,paragraphs} from './sheet-parts.js';
import {createForms} from './forms.js';
import {canCreate,choicesOf,racialWeapons} from './builder.js';
import {equip} from './item-drop.js';

const TABS=[['main','sheet.main'],['spells','spells'],['inventory','sheet.inventory'],['features','sheet.features'],['effects','effects'],['notes','sheet.notes']];
const LISTS=['items','spells','effects'];
const round=value=>Math.round(value*100)/100;

/** The player sheet: banner, a line of numbers, the six attributes, tabs and one scrolling panel. */
export function createCharacterSheet(env){
  const {doc,t,api,root:shell,actions}=env,parts=createSheetParts(env),forms=createForms({doc,t}),{el,d,can,lists,ready,column,control,amount,number,toChat,toggleCell,vital,hitPoints}=parts;
  let tab='main',edit=false,shown;
  const entries=()=>LISTS.flatMap(path=>list(d()[path]).map(entry=>({entry,path}))),find=id=>entries().find(row=>row.entry.id===id);
  const change=(path,id,run)=>env.mutate(data=>{const row=list(data[path]).find(item=>item.id===id);if(row)run(row,data);});
  const remove=(path,id)=>env.mutate(data=>{data[path]=list(data[path]).filter(row=>row.id!==id);if(path==='spells')data.memorized=list(data.memorized).filter(row=>row.spellId!==id);data.favorites=list(data.favorites).filter(key=>!key.endsWith(`:${id}`));});

  // ---- favorites and order
  const favorites=()=>[...new Set(list(d().favorites))],isFavorite=key=>favorites().includes(key);
  const favorite=key=>({id:'favorite',label:t(isFavorite(key)?'sheet.unfavorite':'sheet.favorite'),run:()=>env.mutate(data=>{const keys=list(data.favorites);data.favorites=keys.includes(key)?keys.filter(item=>item!==key):[...keys,key];})});
  const inserted=(ids,id,before)=>{const rest=ids.filter(item=>item!==id),at=before===null?-1:rest.indexOf(before);rest.splice(at<0?rest.length:at,0,id);return rest;};
  const moveFavorite=(key,before)=>env.mutate(data=>{data.favorites=inserted(favorites(),key,before);});
  const ordered=rows=>{const order=new Map(list(d().listOrder).map((id,index)=>[id,index]));return rows.map((row,index)=>({row,at:order.get(row.entry.id)??1e6+index})).sort((a,b)=>a.at-b.at).map(item=>item.row);};
  function moveEntry(id,before,ids){env.mutate(data=>{const all=ordered(entries()).map(row=>row.entry.id),next=inserted(ids,id,before),slots=all.map((value,index)=>ids.includes(value)?index:-1).filter(index=>index>=0);slots.forEach((slot,index)=>{all[slot]=next[index];});data.listOrder=all;});}

  // ---- rows
  const plainRows=rows=>rows.map(row=>({...row,first:row.first&&row.key==='base'}));
  const texts=value=>paragraphs(value).map(line=>el('p','',line));
  const facts=rows=>{const box=el('dl','od2-facts');for(const [label,value] of rows)if(value){const line=el('div');line.append(el('dt','',label),el('dd','',String(value)));box.append(line);}return box.childElementCount?[box]:[];};
  const describe=(entry)=>[...facts((FIELDS[entry.type]||[]).map(field=>[t(field.label),shownValue(field,object(entry.data),t)])),...texts(entry.data?.description)];
  function readText(title,text){const window=env.openModal(title),body=el('div','od2-modal-body od2-reading');body.append(...texts(text));window.append(body);}
  const roll=(label,text,run)=>control('od2-roll',label,run,{text,disabled:!can()});
  function weaponCells(item){
    const shot=weaponKind(item)==='shot'?ammoFor(d(),item)[0]:null,plan=weaponAttack(d(),item,{ammo:shot}),bonus=plan.hurt.reduce((sum,row)=>sum+row.value,0),dice=plan.dice?`${plan.dice}${bonus?` ${signed(bonus)}`:''}`:'—';
    return {hit:lists.sources(roll(`${t('attack')} · ${item.name}`,signed(plan.bonus+plan.ease_),()=>actions.weapon(item)),()=>[...plainRows(plan.hit),...plan.ease.map(row=>({...row}))]),damage:dice,range:item.data?.range?`${item.data.range} m`:'',uses:weaponKind(item)==='shot'?`×${ammoFor(d(),item).reduce((sum,row)=>sum+numeric(row.quantity,1),0)}`:'',plain:{hit:signed(plan.bonus+plan.ease_)}};
  }
  const countCell=(path,entry,key)=>amount({label:`${t('quantity')} · ${entry.name}`,text:`×${numeric(entry.quantity,1)}`,current:numeric(entry.quantity,1),key:`${key}-${entry.id}`,apply:typed=>change(path,entry.id,row=>{row.quantity=Math.trunc(applyAmount(numeric(entry.quantity,1),typed));})});
  function useOf({entry,path}){
    if(entry.type==='weapon')return ()=>actions.weapon(entry);if(path==='spells')return ()=>castFrom(entry);
    if(entry.type==='magic'&&validDice(entry.data?.healing)&&numeric(entry.quantity,1)>0)return ()=>actions.useHealing(entry);return null;
  }
  function rowFor(source,where){
    const {entry,path}=source,key=`item:${entry.id}`,use=useOf(source),weapon=entry.type==='weapon'?weaponCells(entry):null,off=path==='effects'?entry.enabled===false:entry.type==='weapon'&&!entry.equipped;
    return {id:entry.id,entryId:entry.id,favorite:key,name:entry.name,off,tags:new Set([entry.equipped&&'equipped',entry.type,path==='effects'&&(entry.enabled!==false?'active':'inactive')].filter(Boolean)),search:entry.data?.description,cells:weapon||{},plain:weapon?.plain,
      use:use&&can()?event=>env.act(null,event,use):null,detail:()=>describe(find(entry.id)?.entry||entry),
      tools:()=>[control('od2-tool',`${t('edit')} · ${entry.name}`,()=>env.editOwned(path,entry.id),{glyph:'pencil'}),control('od2-tool',`${t('sheet.delete')} · ${entry.name}`,()=>remove(path,entry.id),{glyph:'trash'})],
      menu:()=>[can()&&favorite(key),can()&&{id:'edit',label:t('edit'),run:()=>env.act(null,null,()=>env.editOwned(path,entry.id))},
        can()&&{id:'duplicate',label:t('sheet.duplicate'),run:()=>env.mutate(data=>{data[path]=[...list(data[path]),{...structuredClone(entry),id:crypto.randomUUID(),equipped:false}];})},
        {id:'chat',label:t('sheet.toChat'),run:()=>env.act(null,null,()=>toChat(entry.name,paragraphs(entry.data?.description)))},can()&&{id:'delete',label:t('sheet.delete'),run:()=>remove(path,entry.id)}]};
  }
  const fixed=(key,name,cells,use,{detail,sub='',off=false,sources,search=''}={})=>({id:key,favorite:key,name,sub,cells,off,search,tags:new Set(),use:use&&can()?event=>env.act(null,event,use):null,detail:detail||(sources?()=>facts(sources().map(row=>[row.name||t(row.key),row.first?String(row.value):signed(row.value)])):null),
    tools:()=>[],menu:()=>[can()&&favorite(key),detail&&{id:'chat',label:t('sheet.toChat'),run:()=>env.act(null,null,()=>toChat(name,paragraphs(search)))}]});

  // ---- class abilities
  const usesCell=row=>amount({label:`${t('uses')} · ${row.name}`,text:`${row.uses.value}/${row.uses.max}`,current:row.uses.value,key:`use-${row.id}`,apply:typed=>env.mutate(data=>{data.used={...object(data.used),[row.id]:row.uses.max-clamp(Math.trunc(applyAmount(row.uses.value,typed)),0,row.uses.max)};})});
  const spend=row=>async()=>{await env.commit(data=>{data.used={...object(data.used),[row.id]:whole(object(data.used)[row.id])+1};});await toChat(`${env.name()} · ${row.name}`,[]);};
  function abilityRow(row,where){
    const text=[row.text,...row.improves.map(step=>`${t('level')} ${step.level}: ${step.text}`)].join('\n'),use=row.uses&&row.uses.value>0?spend(row):null;
    return fixed(`ability:${row.id}`,row.name,{uses:row.uses?usesCell(row):null,...(where==='features'?{level:row.level}:{})},use,{detail:()=>texts(text),search:text,off:!!row.uses&&!row.uses.value});
  }

  // ---- spells
  const spellOf=id=>list(d().spells).find(row=>row.id===id),ritual=()=>!!shown.casting?.circleFrom;
  const free=spell=>whole(object(d().used)[`spell:${spell.id}`])<1;
  /** A click uses the daily exclusive spell, a memorized copy, or a slot of the warlock. */
  async function castFrom(spell,memory){
    const casting=shown.casting,circle=spellCircle(spell,casting);
    if(isExclusive(spell,casting)&&free(spell)&&!memory)return actions.cast(spell,{circle,spend:()=>env.commit(data=>{data.used={...object(data.used),[`spell:${spell.id}`]:1};})});
    const row=memory||list(d().memorized).find(entry=>entry.spellId===spell.id&&!entry.used);
    if(row)return actions.cast(spell,{circle:row.circle,spend:()=>env.commit(data=>{castMemorized(data,row.id);})});
    if(ritual()){const open=casting.slots.findIndex((max,index)=>index+1>=circle&&usedIn(index+1)<max)+1;if(!open)throw Object.assign(Error(),{code:'spell_spent'});return actions.cast(spell,{circle:open,spend:()=>env.commit(data=>{memorize(data,spell,open);const last=data.memorized.at(-1);castMemorized(data,last.id);})});}
    throw Object.assign(Error(),{code:'spell_not_memorized'});
  }
  const usedIn=circle=>list(d().memorized).filter(row=>row.circle===circle).length;
  /** One line per memorized copy: the name casts it, the menu forgets it. */
  function memoryRows(where){
    if(!shown.casting||ritual())return [];
    return list(d().memorized).map(row=>({row,spell:spellOf(row.spellId)})).filter(({spell})=>spell).sort((a,b)=>a.row.circle-b.row.circle).map(({row,spell})=>({id:row.id,name:spell.name,sub:where==='main'?`${row.circle}º`:'',favorite:`item:${spell.id}`,off:row.used,tags:new Set(['spell']),search:spell.data?.description,
      cells:{range:spell.data?.range,save:spellSave(spell),uses:t(row.used?'spell.spent':'spell.ready')},use:can()&&!row.used?event=>env.act(null,event,()=>castFrom(spell,row)):null,detail:()=>describe(spell),tools:()=>[el('span'),control('od2-tool',`${t('spell.forget')} · ${spell.name}`,()=>forget(row.id),{glyph:'trash'})],
      menu:()=>[can()&&{id:'forget',label:t('spell.forget'),run:()=>forget(row.id)},can()&&row.used&&{id:'restore',label:t('spell.restore'),run:()=>env.mutate(data=>{const own=list(data.memorized).find(item=>item.id===row.id);if(own)own.used=false;})},can()&&favorite(`item:${spell.id}`)]}));
  }
  const forget=id=>env.mutate(data=>{data.memorized=list(data.memorized).filter(row=>row.id!==id);});
  const spellSave=spell=>spell.data?.saveType?`${spell.data.saveType.toUpperCase()}${isExclusive(spell,shown.casting)?` ${signed(-2)}`:''}`:'';

  // ---- lists
  const COLUMNS={main:()=>[column('hit','attack',52,5),column('damage','damage',84,4),column('range','range',70,1),column('save','spell.save',44,2),column('uses','uses',58,3)],
    spells:()=>[column('range','range',90,1),column('duration','duration',96,0),column('save','spell.save',44,2),column('uses','uses',58,3),column('memorize','spell.memorizeShort',64,4)],
    inventory:()=>[column('equipped','sheet.equippedShort',58,3),column('damage','sheet.value',74,1),column('quantity','sheet.quantityShort',48,4),column('weight','load',48,2)],
    features:()=>[column('level','level',44,1),column('uses','uses',50,2)],effects:()=>[column('bonus','sheet.value',150,2),column('duration','rounds',70,1),column('equipped','sheet.active',50,3)]};
  function listTab(id,sections,{facts:top,move=moveEntry,tools=true,filters=[]}={}){
    const box=el('div','od2-tab-content'),groups=el('div');if(top)box.append(top);
    const draw=()=>{groups.replaceChildren(lists.list(id,{sections:sections(),columns:COLUMNS[id](),edit,move:can()?move:null}));lists.fit();};
    if(tools&&sections().reduce((sum,section)=>sum+section.rows.length,0)>5)box.append(lists.toolbar(id,{filters,placeholder:t('search'),redraw:draw}));box.append(groups);draw();return box;
  }
  const addButtons=(types,kinds)=>can()?[control('od2-button',null,()=>env.pick(types),{text:t('add'),key:'add'}),...(edit?kinds.map(kind=>control('od2-button',null,()=>env.create(kind,t(`itemType.${kind}`)),{text:`${t('new')}: ${t(`itemType.${kind}`)}`,key:`new-${kind}`})):[])]:[];
  function favoriteRows(){
    return favorites().map(key=>{
      const [kind,id]=[key.slice(0,key.indexOf(':')),key.slice(key.indexOf(':')+1)];
      if(kind==='item'){const row=find(id);if(!row)return null;const view=rowFor(row,'main');view.id=key;if(row.path==='spells')view.cells={range:row.entry.data?.range,save:spellSave(row.entry)};return view;}
      if(kind==='ability'){const row=shown.abilities.find(item=>item.id===id);return row?{...abilityRow(row,'main'),id:key}:null;}
      if(kind==='chance'){const row=shown.chances.find(item=>item.id===id);return row?fixed(key,t(`chance.${id}`),{hit:`${row.value}/6`},()=>actions.chance(t(`chance.${id}`),row)):null;}
      if(kind==='save'&&id in SAVES)return fixed(key,t(`save.${id}`),{hit:String(shown.saves[id].value)},()=>actions.save(id),{sources:()=>shown.saves[id].rows});
      if(kind==='test'&&ABILITIES.includes(id))return fixed(key,t(`ability.${id}`),{hit:String(abilityScore(d(),id))},()=>actions.ability(id));return null;
    }).filter(Boolean);
  }
  function main(){
    return listTab('main',()=>{
      const pinned=favoriteRows(),keys=new Set(pinned.map(row=>row.favorite)),items=ordered(entries().filter(row=>row.path==='items')),fresh=rows=>rows.filter(row=>!keys.has(row.favorite));
      const weapons=items.filter(({entry})=>entry.type==='weapon').sort((a,b)=>Number(!!b.entry.equipped)-Number(!!a.entry.equipped)).map(row=>rowFor(row,'main')),healing=items.filter(({entry})=>entry.type==='magic'&&validDice(entry.data?.healing)).map(row=>{const view=rowFor(row,'main');view.cells={damage:row.entry.data.healing,uses:`×${numeric(row.entry.quantity,1)}`};return view;});
      const exclusive=shown.casting?.exclusive?list(d().spells).filter(spell=>isExclusive(spell,shown.casting)).map(spell=>({...rowFor({entry:spell,path:'spells'},'main'),off:!free(spell),cells:{range:spell.data?.range,save:spellSave(spell),uses:t(free(spell)?'spell.ready':'spell.spent')}})):[];
      return [{id:'favorites',title:t('sheet.favorites'),rows:pinned,keep:edit,move:moveFavorite,drop:source=>moveFavorite(source.key,null)},{id:'weapons',title:t('sheet.attacks'),rows:fresh(weapons)},
        {id:'memorized',title:t('spells'),rows:[...fresh(exclusive),...memoryRows('main')]},{id:'abilities',title:t('sheet.features'),rows:fresh(shown.abilities.map(row=>abilityRow(row,'main')))},{id:'healing',title:t('healing'),rows:fresh(healing)}];
    });
  }
  function spells(){
    const casting=shown.casting,known=ordered(entries().filter(row=>row.path==='spells')),top=el('div','od2-tab-facts');
    if(casting)casting.slots.forEach((max,index)=>{if(!max)return;const box=el('span','od2-fact',`${index+1}º `),taken=usedIn(index+1);box.append(el('b','',`${taken}/${max}`));box.title=`${t('spell.circle')} ${index+1}`;top.append(box);});
    top.append(...addButtons(['spell'],['spell']));
    return listTab('spells',()=>{
      const memory=memoryRows('spells'),groups=new Map();
      for(const row of known){const circle=spellCircle(row.entry,casting)||0;if(!groups.has(circle))groups.set(circle,[]);groups.get(circle).push(row);}
      return [{id:'memorized',title:t('spell.memorized'),rows:memory},...[...groups].sort((a,b)=>a[0]-b[0]).map(([circle,rows])=>({id:`circle-${circle}`,title:circle?`${t('spell.circle')} ${circle}`:t('spells'),rows:rows.map(row=>{
        const view=rowFor(row,'spells'),spell=row.entry,own=isExclusive(spell,casting),slot=casting?casting.slots.findIndex((max,index)=>max&&spellCircles(spell,casting).some(value=>value<=index+1)&&usedIn(index+1)<max)+1:0;
        view.use=can()&&casting?event=>env.act(null,event,()=>ritual()||own&&free(spell)||list(d().memorized).some(entry=>entry.spellId===spell.id&&!entry.used)?castFrom(spell):env.mutate(data=>memorize(data,spell,slot||circle))):null;
        view.cells={range:spell.data?.range,duration:spell.data?.duration,save:spellSave(spell),uses:own?t(free(spell)?'spell.ready':'spell.spent'):null,memorize:casting&&!ritual()?control('od2-memorize',`${t('spell.memorize')} · ${spell.name}`,()=>env.mutate(data=>memorize(data,spell,slot)),{text:'+',disabled:!can()||!slot,key:`memorize-${spell.id}`}):null};return view;})}))];
    },{facts:top});
  }
  function inventory(){
    const top=el('div','od2-tab-facts od2-coins'),load=shown.load;
    for(const coin of Object.keys(COINS)){const box=el('span','od2-fact',`${t(`coin.${coin}`)} `);box.append(number(t(`coin.${coin}`),whole(object(d().currency)[coin]),(data,value)=>{data.currency={...object(data.currency),[coin]:value};},{key:`coin-${coin}`}));top.append(box);}
    const weight=el('span','od2-load',`${t('load')} `),bar=el('progress');bar.max=Math.max(1,load.max);bar.value=Math.min(load.max,load.value);bar.setAttribute('aria-label',t('load'));weight.append(el('b','',`${load.value} / ${load.max}`),bar);if(load.over)weight.classList.add('od2-over');top.append(weight,...addButtons(['weapon','ammo','armor','gear','magic'],['weapon','armor','gear']));
    return listTab('inventory',()=>['weapon','ammo','armor','gear','magic'].map(type=>({id:type,title:t(`group.items.${type}`),rows:ordered(entries().filter(row=>row.path==='items'&&row.entry.type===type)).map(row=>{
      const {entry}=row,view=rowFor(row,'inventory'),value=type==='weapon'?weaponAttack(d(),entry,{ammo:ammoFor(d(),entry)[0]}).dice:type==='ammo'?entry.data?.damage:type==='armor'?signed(whole(entry.data?.bonus)+whole(entry.data?.magicBonus)):type==='magic'?entry.data?.healing:'';
      const worn=['weapon','armor','magic'].includes(type);
      view.cells={equipped:worn?toggleCell(`${t('sheet.equipped')} · ${entry.name}`,!!entry.equipped,()=>env.mutate(data=>{data.items=equip(list(data.items),entry.id,!entry.equipped);}),!can(),`equipped-${entry.id}`):null,damage:value||null,quantity:countCell('items',entry,'quantity'),weight:itemLoad(entry)?String(round(itemLoad(entry))):null};
      view.plain={equipped:entry.equipped?'✓':''};if(type==='weapon')view.off=false;return view;})})),{facts:top,filters:[['equipped',t('sheet.equipped')],['weapon',t('group.items.weapon')],['armor',t('group.items.armor')],['gear',t('group.items.gear')],['magic',t('group.items.magic')]]});
  }
  const features=()=>listTab('features',()=>['class','specialization','race'].map(origin=>({id:origin,title:object(d().build)[origin]?.name||t(origin),rows:shown.abilities.filter(row=>row.origin===origin).map(row=>abilityRow(row,'features'))})),{move:null,tools:false});
  function effects(){
    const top=el('div','od2-tab-facts'),chips=parts.conditionChips(edit||can());top.append(...(chips?[chips]:[]),...(can()?[control('od2-button',null,()=>env.create('effect',t('itemType.effect')),{text:t('effect.add'),key:'add-effect'})]:[]));
    return listTab('effects',()=>[{id:'effects',title:t('effects'),rows:ordered(entries().filter(row=>row.path==='effects')).map(row=>{const {entry}=row,view=rowFor(row,'effects');
      view.use=can()?event=>env.act(null,event,()=>env.editOwned('effects',entry.id)):null;view.cells={bonus:[parts.effectText(entry.data),entry.data?.condition?t(`condition.${entry.data.condition}`):''].filter(Boolean).join(' · '),duration:whole(entry.data?.rounds)||null,equipped:toggleCell(`${t('sheet.active')} · ${entry.name}`,entry.enabled!==false,()=>change('effects',entry.id,item=>{item.enabled=item.enabled===false;}),!can(),`effect-${entry.id}`)};return view;})}],{facts:top,tools:false});
  }
  function notes(){
    const box=el('div','od2-biography');
    for(const [key,label] of [['languages','notes.languages'],['appearance','notes.appearance'],['personality','notes.personality'],['history','notes.history'],['notes','notes.other']]){
      const value=String(d()[key]||'');if(edit&&can())box.append(forms.text(t(label),value,text=>env.quiet(data=>{data[key]=text;}),{long:true}).node);
      else if(value.trim()){const part=el('section','od2-group');part.append(el('h3','',t(label)),...texts(value));box.append(part);}
    }
    if(!box.childElementCount)box.append(el('p','od2-empty',t('empty')));return box;
  }

  // ---- side of the opening tab
  function side(){
    const aside=el('div','od2-core-side'),rows=shown.chances;
    if(rows.length){
      const box=el('section','od2-skill-list');box.append(el('h3','',t('talents')));
      for(const row of rows){const name=t(`chance.${row.id}`),key=`chance:${row.id}`,node=control('od2-skill-row',`${name} ${row.value} ${t('in6')}`,()=>actions.chance(name,row),{disabled:!can(),key});node.removeAttribute('title');node.dataset.od2Chance=row.id;node.append(el('span','',name),el('b','',`${row.value} ${t('in6')}`));
        const read=row.text&&{id:'read',label:t('sheet.read'),run:()=>readText(name,row.text)};
        node.oncontextmenu=event=>{event.preventDefault();lists.menu([read,can()&&favorite(key)],node,{x:event.clientX,y:event.clientY});};if(can())lists.draggable(node,{kind:'chance',key});box.append(node);}
      aside.append(box);
    }
    const box=el('section','od2-traits'),dl=el('dl'),row=(label,value)=>{if(value===''||value===null||value===undefined)return;const line=el('div'),dd=el('dd');dd.append(value.nodeType?value:String(value));line.append(el('dt','',label),dd);dl.append(line);},next=shown.nextXp,race=object(d().build).race;
    const xp=el('span');xp.append(xpControl(),...(next===null?[]:[` / ${api.i18n.number(next)}`]));row(t('xp'),xp);
    row(t('load'),`${shown.load.value} / ${shown.load.max}`);row(t('money'),Object.keys(COINS).filter(id=>whole(object(d().currency)[id])).map(id=>`${whole(d().currency[id])} ${t(`coin.${id}`)}`).join(' '));
    row(t('infravision'),whole(race?.data?.infravision)?`${race.data.infravision} m`:'');row(t('movement.run'),`${shown.movement.run} m`);row(t('movement.climb'),`${shown.movement.climb} m`);row(t('movement.swim'),`${shown.movement.swim} m`);
    row(t('hitDie'),`1d${byLevel(object(d().build).specialization?.data?.rules?.hitDieFrom,shown.level,object(d().build).class?.data?.rules?.hitDie??8)}`);if(shown.sneak)row(t('attack.sneak'),`×${shown.sneak}`);
    const names=list(d().mastery).map(id=>list(d().items).find(item=>item.data?.identifier===id)?.name||id.replace(/-/g,' ')).concat(list(d().masteryGroups).map(id=>t(`group.${id}`)));row(t('mastery'),names.join(', '));row(t('notes.languages'),String(d().languages||''));
    box.append(el('h3','',t('sheet.traits')),dl);aside.append(box);return aside;
  }
  /** What is written with + goes through the race bonus; a plain number replaces the total. */
  const xpControl=()=>amount({label:t('xp'),text:api.i18n.number(numeric(d().xp)),current:numeric(d().xp),key:'xp',apply:typed=>env.mutate(data=>{if(typed.mode==='add')gainXp(data,typed.value);else data.xp=Math.max(0,applyAmount(numeric(data.xp),typed));})});
  function status(){
    const strip=el('div','od2-status'),dying=object(d().dying);
    if(dying.active)strip.append(parts.line(t('dying'),el('b','',`${t('rounds')} ${whole(dying.rounds)}`),control('od2-button',null,()=>actions.endRound(),{text:t('dying.test'),disabled:!can(),key:'agonize'})));
    if(dying.dead)strip.append(parts.line(t('dying.dead'),control('od2-link',null,()=>env.mutate(data=>{revive(data);}),{text:t('dying.revive'),disabled:!can(),key:'revive'})));
    const chips=parts.conditionChips(false);if(chips)strip.append(chips);if(shown.load.over)strip.append(el('span','od2-bad-text',t('load.over')));
    return strip.childElementCount?strip:null;
  }
  function core(){const box=el('div','od2-core'),panel=main(),strip=status();panel.classList.add('od2-core-list');if(strip)panel.prepend(strip);box.append(side(),panel);return box;}

  // ---- head
  function header(){
    const build=object(d().build),title=edit?(()=>{const box=el('label','od2-name'),input=el('input');input.value=env.name();input.maxLength=120;input.setAttribute('aria-label',t('name'));input.dataset.od2Key='name';input.oninput=()=>env.rename(input.value);box.append(input);return box;})():null;
    return parts.banner({title:env.name(),name:title,line:[build.race?.name,`${build.specialization?.name||build.class?.name||''}${build.class?` ${shown.level}`:''}`,d().alignment?t(`alignment.${d().alignment}`):''],actions:[
      canCreate(d())?parts.headButton(t('builder.create'),()=>env.build('create'),{disabled:!can(),key:'create'}):parts.headButton(t('builder.levelUp'),()=>env.build('level'),{glyph:'up',disabled:!can()||!shown.canLevelUp,key:'level'}),
      parts.headButton(t('day.new'),openDay,{glyph:'moon',disabled:!can(),key:'day'}),parts.headButton(t('sheet.editMode'),()=>{edit=!edit;env.render();},{glyph:'pencil',disabled:!can(),pressed:edit,key:'mode',local:true,data:{od2EditMode:''}}),
      edit&&parts.headButton(t('token.options'),env.openToken,{key:'token'}),edit&&parts.headButton(t('sheet.adjustments'),openAdjustments,{key:'adjust'})]});
  }
  function openDay(){
    const window=env.openModal(t('day.new')),state={rest:'normal'};
    const {node,submit}=forms.form(window,t('day.start'),async()=>{const healing=state.rest==='full'?(await actions.healRoll('1d3 + 1',t('day.full'))):1;await env.commit(data=>{newDay(data,healing);});window.close();},env.failure);
    node.prepend(forms.select(t('day.healing'),[['normal',`${t('day.normal')} · 1 ${t('hitPointsShort')}`],['full',`${t('day.full')} · 1d3 + 1 ${t('hitPointsShort')}`]],'normal',value=>{state.rest=value;}).node);submit.focus();
  }
  /** Everything the builder decided, open to correction. */
  function openAdjustments(){
    const window=env.openModal(t('sheet.adjustments')),body=el('div','od2-modal-body');window.append(body);
    const set=run=>{env.mutate(run);},group=(label,...nodes)=>{const box=el('fieldset','od2-form-grid');box.append(el('legend','',t(label)),...nodes.filter(Boolean));body.append(box);};
    async function draw(){
      const data=d(),choice=choicesOf(data),level=levelOf(data),weapons=await env.sources.load(['weapon']).catch(()=>[]),specials=await env.sources.load(['specialization']).catch(()=>[]);if(!window.isConnected)return;body.replaceChildren();
      group('level',forms.number(t('level'),level,value=>{if(value)set(row=>{row.level=value;});},{min:1,max:maxLevel(data)}).node,forms.number(t('xp'),numeric(data.xp),value=>set(row=>{row.xp=value||0;}),{min:0}).node,forms.select(t('alignment'),['law','neutral','chaos'].map(id=>[id,t(`alignment.${id}`)]),data.alignment||'neutral',value=>set(row=>{row.alignment=value;})).node,
        forms.select(t('specialization'),[['',t('target.none')],...specials.filter(item=>item.data.base===object(data.build).class?.data?.identifier).map(item=>[item.id,item.name])],object(data.build).specialization?.id||'',value=>{const item=specials.find(row=>row.id===value);set(row=>{row.build={...object(row.build),specialization:item?{id:item.id,name:item.name,type:item.type,data:item.data}:null};});void draw();}).node);
      group('abilities',...ABILITIES.map(id=>forms.number(t(`ability.${id}`),abilityScore(data,id),value=>{if(value)set(row=>{row.abilities={...object(row.abilities),[id]:value};});},{min:1,max:30}).node));
      const manual=data.hpMode==='manual';group('hitPoints',forms.select(t('hp.mode'),[['rolled',t('hp.rolled')],['manual',t('hp.manual')]],manual?'manual':'rolled',value=>{set(row=>{row.hpMode=value;});void draw();}).node,
        ...(manual?[forms.number(t('hp.max'),whole(data.bars?.bar_1?.max),value=>{if(value)set(row=>{row.bars.bar_1.max=value;});},{min:1}).node]:Array.from({length:level},(_,index)=>forms.number(`${t('level')} ${index+1}`,list(data.hpRolls)[index]??'',value=>set(row=>{const rolls=Array.from({length:Math.max(level,list(row.hpRolls).length)},(_x,at)=>list(row.hpRolls)[at]??0);rolls[index]=value||0;row.hpRolls=rolls;}),{min:0,max:20}).node)));
      group('sheet.other',forms.number(t('armorClass'),whole(data.acOther),value=>set(row=>{row.acOther=value||0;}),{min:-20,max:20}).node,forms.number(t('attackBase'),whole(data.attackOther),value=>set(row=>{row.attackOther=value||0;}),{min:-20,max:20}).node,
        ...Object.keys(SAVES).map(id=>forms.number(id.toUpperCase(),whole(object(data.saveOther)[id]),value=>set(row=>{row.saveOther={...object(row.saveOther),[id]:value||0};}),{min:-20,max:20}).node),
        forms.number(t('movement'),data.movement??whole(object(data.build).race?.data?.movement,9),value=>set(row=>{if(value===null)delete row.movement;else row.movement=value;}),{min:0,max:100}).node);
      if(choice.saves.length||choice.mastery||choice.racialWeapon)group('step.choices',
        choice.saves.length?forms.select(`${t('builder.saveBonus')} +1`,[['',t('target.none')],...choice.saves.map(id=>[id,t(`save.${id}`)])],data.saveChoice||'',value=>set(row=>{row.saveChoice=value;})).node:null,
        ...Array.from({length:choice.mastery},(_,index)=>forms.select(`${t('mastery')}${choice.mastery>1?` ${index+1}`:''}`,[['',t('target.none')],...weapons.map(item=>[item.data.identifier,item.name])],list(data.mastery)[index]||'',value=>set(row=>{const next=list(row.mastery).slice();next[index]=value;row.mastery=next.map(item=>item||'');})).node),
        choice.racialWeapon?forms.select(t('racialWeapon'),[['',t('target.none')],...racialWeapons(choice.racialWeapon,weapons).map(item=>[item.data.identifier,item.name])],data.racialWeapon||'',value=>set(row=>{row.racialWeapon=value;})).node:null,
        choice.groups?forms.checks(t('mastery.groups'),WEAPON_GROUPS.map(id=>[id,t(`group.${id}`)]),list(data.masteryGroups),value=>set(row=>{row.masteryGroups=value;})).node:null);
      if(choice.talents.length){const points=talentPoints(data);group('talents',...choice.talents.map(id=>forms.number(t(`chance.${id}`),whole(object(data.talents)[id],2),value=>{if(value)set(row=>{row.talents={...object(row.talents),[id]:value};});},{min:1,max:5}).node),el('output','od2-goal',t('builder.pointsLeft',{count:points.total-points.spent})));}
    }
    void draw();
  }
  function vitals(){
    const box=el('section','od2-vitals');box.setAttribute('aria-label',t('sheet.summary'));
    box.append(vital('armorClass',String(shown.armor.value),{rows:()=>plainRows(shown.armor.rows),data:'ac',short:'armorShort'}),hitPoints('character'),
      ...Object.keys(SAVES).map(id=>vital(`save.${id}`,String(shown.saves[id].value),{rows:()=>shown.saves[id].rows,run:()=>actions.save(id),data:id,short:`save.short.${id}`})),
      vital('attack.melee',signed(shown.bac.value),{rows:()=>shown.bac.rows,data:'bac',short:'bac'}),vital('attack.ranged',signed(shown.bad.value),{rows:()=>shown.bad.rows,data:'bad',short:'bad'}),vital('movement',`${shown.movement.value} m`,{rows:()=>shown.movement.rows,data:'movement',short:'movementShort'}));return box;
  }
  function abilityStrip(){
    const box=el('section','od2-abilities');box.setAttribute('aria-label',t('abilities'));
    for(const id of ABILITIES){const score=abilityScore(d(),id),key=`test:${id}`,card=el('div','od2-ability-card'),label=el('small');label.append(el('span','',t(`ability.${id}`)),el('abbr','',t(`ability.short.${id}`)));
      const node=control('od2-ability-check',`${t(`ability.${id}`)} ${score}`,()=>actions.ability(id),{text:String(score),disabled:!can(),key});node.dataset.od2Ability=id;node.oncontextmenu=event=>{event.preventDefault();if(can())lists.menu([favorite(key)],node,{x:event.clientX,y:event.clientY});};
      card.append(label,node,el('i','',signed(modifier(score))));box.append(card);}
    return box;
  }
  const PANELS={main:core,spells,inventory,features,effects,notes},tabs=()=>TABS.filter(([id])=>id!=='spells'||edit||shown.casting||list(d().spells).length);
  function navigation(){
    const nav=el('nav','od2-tabs');nav.setAttribute('aria-label',t('sheet.tabs'));
    for(const [id,label] of tabs()){const node=control('od2-tab',null,()=>{if(tab===id)return;tab=id;env.render();shell.querySelector('.od2-content')?.scrollTo(0,0);},{text:t(label),key:`tab-${id}`,local:true});node.dataset.od2Tab=id;node.setAttribute('aria-current',String(tab===id));nav.append(node);}
    nav.addEventListener('keydown',event=>{const step={ArrowRight:1,ArrowLeft:-1}[event.key];if(!step)return;event.preventDefault();const all=[...nav.children],next=all[(all.indexOf(doc.activeElement)+step+all.length)%all.length];next.focus();next.scrollIntoView({inline:'nearest',block:'nearest'});});return nav;
  }
  function render(notice){
    shown=derive(d());if(!tabs().some(([id])=>id===tab))tab='main';
    parts.redraw(()=>{
      shell.classList.add('od2-board','od2-character');shell.classList.toggle('od2-editing',edit);const frame=el('main','od2-frame'),panel=el('div','od2-content');panel.dataset.od2Panel=tab;panel.tabIndex=-1;
      frame.append(vitals(),abilityStrip(),navigation(),panel);shell.replaceChildren(header(),notice,frame);panel.append(PANELS[tab]());lists.fit();lists.watch(panel);
    });
  }
  return {render,ready,reveal(path,id){tab={items:'inventory',spells:'spells',effects:'effects'}[path]||'main';lists.reveal(tab);env.render();const row=shell.querySelector(`[data-entry-id="${CSS.escape(id)}"]`);row?.classList.add('od2-item--added');row?.scrollIntoView({block:'nearest'});setTimeout(()=>row?.classList.remove('od2-item--added'),1600);}};
}
