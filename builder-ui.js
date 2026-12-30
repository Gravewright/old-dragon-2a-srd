import {createForms} from './forms.js';
import {sourceName} from './sources.js';
import {rollResult} from './rolls.js';
import {ABILITIES,SAVES,RuleError,WEAPON_GROUPS,hitDie,levelOf,list,maximumHp,modifier,numeric,saveValue,signed,talentPoints,whole} from './rules.js';
import {METHODS,RACIAL,alignmentsOf,bundles,choicesOf,createCharacter,distribute,knowsWholeList,learnedSpells,levelUp,newAbilities,pay,placeResult,purse,racialWeapons,specializationsOf,spellsFor,weaponIds} from './builder.js';

const GEAR=['weapon','ammo','armor','gear'];
export const moneyText=(value,t)=>{const row=pay({pc:value},0);return ['po','pp','pc'].filter(id=>row[id]).map(id=>`${row[id]} ${t(`coin.${id}`)}`).join(' ')||`0 ${t('coin.po')}`;};
const byName=(a,b)=>a.name.localeCompare(b.name);
/** Equal names from two books stay apart: the second one says where it comes from. */
export function labelled(items,t){const count=new Map();for(const item of items)count.set(item.name,(count.get(item.name)||0)+1);return items.map(item=>[item,count.get(item.name)>1&&item.source?`${item.name} · ${sourceName(item.source,t)}`:item.name]);}

function talentFields(forms,t,data,ids,talents,change){
  const box=forms.el('fieldset','od2-checks'),left=forms.el('output','od2-goal');
  const show=()=>{const points=talentPoints({...data,talents});left.textContent=t('builder.pointsLeft',{count:points.total-points.spent});left.classList.toggle('od2-bad-outcome',points.spent>points.total);change(talents);};
  box.append(forms.el('legend','',t('talents')),left);
  for(const id of ids){talents[id]??=2;box.append(forms.number(t(`chance.${id}`),talents[id],value=>{talents[id]=whole(value,2);show();},{min:2,max:5}).node);}
  show();return box;
}
function masteryFields(forms,t,choice,weapons,chosen,groups,change){
  const box=forms.el('div','od2-form-grid'),options=[['',t('target.none')],...weapons.filter((item,index)=>weapons.findIndex(row=>row.data.identifier===item.data.identifier)===index).map(item=>[item.data.identifier,item.name])];
  for(let index=0;index<choice.mastery;index++)box.append(forms.select(`${t('mastery')}${choice.mastery>1?` ${index+1}`:''}`,options,chosen[index]||'',value=>{chosen[index]=value;change();}).node);
  if(choice.groups)box.append(forms.checks(t('mastery.groups'),WEAPON_GROUPS.map(id=>[id,t(`group.${id}`)]),groups.slice(),value=>{groups.splice(0,groups.length,...value);change();}).node);
  return box;
}

/** Creation reads every book this table marked: races, classes, specializations, spells and equipment. */
export async function openBuilder({doc,t,api,modal,sources,draft,commit,failure}){
  const forms=createForms({doc,t}),{el}=forms,window=modal(t('builder.create'),{width:700});window.classList.add('od2-builder');
  const body=el('div','od2-modal-body');window.append(body);body.append(el('p','od2-empty',t('loading')));
  let books;try{books=await sources.load(['race','class','specialization','spell',...GEAR]);}catch(error){body.replaceChildren(el('p','od2-notice',failure(error)));return;}
  if(!window.isConnected)return;
  const of=type=>books.filter(item=>item.type===type).sort(byName),races=of('race'),classes=of('class');
  if(!races.length||!classes.length){body.replaceChildren(el('p','od2-notice',t('error.builder_no_books')));return;}
  const state={step:0,method:'adventurer',results:null,order:null,places:[],strong:'str',weak:'cha',manual:Object.fromEntries(ABILITIES.map(id=>[id,whole(draft.abilities?.[id],10)])),
    race:races[0],class:classes[0],specialization:null,alignment:'neutral',saveChoice:'',mastery:[],racialWeapon:'',talents:{},spells:[],random:null,currency:null,items:[]};
  const STEPS=['abilities','origin','choices','spells','gear'];
  const roll=async(expression,label,repeat=1)=>{const message=await api.dice.roll(expression,{label:String(label).slice(0,48),visibility:'public',repeat},{requestId:crypto.randomUUID()});return message.roll?.batch?message.roll.batch.map(row=>rollResult(row).total):[rollResult(message).total];};
  function scores(){
    const method=METHODS[state.method];if(state.method==='manual')return state.manual;if(!state.results)throw new RuleError('builder_roll');
    if(method.base)return distribute(state.results,state.places);
    return Object.fromEntries(ABILITIES.map(id=>[id,state.results[state.order[id]]]));
  }
  const preview=()=>{let abilities;try{abilities=scores();}catch{abilities=state.manual;}return {...draft,level:1,xp:0,abilities,build:{race:state.race,class:state.class,specialization:state.specialization},saveChoice:state.saveChoice,talents:state.talents,hpRolls:[],hpMode:'rolled',items:[],effects:[]};};
  const casterRows=()=>spellsFor(of('spell'),preview()),picksSpells=()=>{const casting=choicesOf(preview()).casting;return casting&&!knowsWholeList(casting)&&casting.slots.length;};
  const picks=()=>{const choice=choicesOf(preview());return choice.saves.length||choice.mastery||choice.talents.length||racialWeapons(choice.racialWeapon,of('weapon')).length;};
  const shown=()=>STEPS.filter(id=>id==='spells'?picksSpells():id!=='choices'||picks());

  function abilitiesStep(box){
    const method=METHODS[state.method];
    box.append(forms.select(t('builder.method'),Object.keys(METHODS).map(id=>[id,t(`method.${id}`)]),state.method,value=>{state.method=value;state.results=null;state.places=[];draw();}).node);
    if(state.method==='manual'){const grid=el('div','od2-form-grid od2-six');for(const id of ABILITIES)grid.append(forms.number(t(`ability.${id}`),state.manual[id],value=>{state.manual[id]=whole(value,10);},{min:2,max:20}).node);box.append(grid);return;}
    if(method.racial){
      const fixed=RACIAL[state.race.data.identifier];if(fixed)[state.strong,state.weak]=fixed;
      box.append(forms.select(t('race'),labelled(races,t).map(([item,name])=>[races.indexOf(item),name]),races.indexOf(state.race),value=>{setRace(races[value]);state.results=null;draw();}).node);
      if(!fixed)for(const [key,label] of [['strong','builder.strong'],['weak','builder.weak']])box.append(forms.select(t(label),ABILITIES.map(id=>[id,t(`ability.${id}`)]),state[key],value=>{state[key]=value;state.results=null;}).node);
    }
    const run=el('button','od2-button od2-primary',t(state.results?'builder.rollAgain':'builder.rollAbilities'));run.type='button';
    run.onclick=()=>void attempt(async()=>{
      if(method.racial){
        if(state.strong===state.weak)throw new RuleError('builder_same_ability');
        const [strong]=await roll('2d6 + 6',t(`ability.${state.strong}`)),[weak]=await roll('2d6 + 3',t(`ability.${state.weak}`)),rest=await roll('3d6',t('abilities'),4),others=ABILITIES.filter(id=>id!==state.strong&&id!==state.weak);
        state.results=[strong,weak,...rest];state.order=Object.fromEntries([[state.strong,0],[state.weak,1],...others.map((id,index)=>[id,index+2])]);
      }else{state.results=await roll(method.expression,t('abilities'),method.count||6);state.order=Object.fromEntries(ABILITIES.map((id,index)=>[id,index]));state.places=state.results.map(()=>'');}
      draw();
    });
    box.append(run);if(!state.results)return;const grid=el('div','od2-form-grid od2-six');
    if(method.base){
      const total=el('div','od2-score-line'),sum=()=>{total.replaceChildren();let values;try{values=distribute(state.results,state.places);}catch(error){total.append(el('span','od2-notice',failure(error)));return;}for(const id of ABILITIES)total.append(el('span','',`${t(`ability.${id}`)} ${values[id]}`));};
      state.results.forEach((value,index)=>grid.append(forms.select(`${t('builder.die')} ${value}`,[['',t('target.none')],...ABILITIES.map(id=>[id,t(`ability.${id}`)])],state.places[index],id=>{state.places[index]=id;sum();}).node));box.append(grid,total);sum();return;
    }
    const free=!method.order&&!method.racial;
    for(const id of ABILITIES){
      if(!free||method.racial){const value=state.results[state.order[id]],cell=el('div','od2-field');cell.append(el('span','',t(`ability.${id}`)),el('b','',`${value} (${signed(modifier(value))})`));grid.append(cell);continue;}
      grid.append(forms.select(t(`ability.${id}`),state.results.map((value,index)=>[index,`${value} (${signed(modifier(value))})`]),state.order[id],value=>{state.order=placeResult(state.order,id,Number(value));draw();}).node);
    }
    box.append(grid);
  }
  function setRace(race){state.race=race;state.saveChoice='';if(state.specialization&&!specializationsOf(of('specialization'),state.class,race).includes(state.specialization))state.specialization=null;}
  function originStep(box){
    const specials=specializationsOf(of('specialization'),state.class,state.race),alignments=alignmentsOf(state.specialization);if(!alignments.includes(state.alignment))state.alignment=alignments[0];
    const grid=el('div','od2-form-grid');
    const pick=(label,items,value,change,none)=>forms.select(t(label),[...(none?[['-1',t('target.none')]]:[]),...labelled(items,t).map(([item,name])=>[items.indexOf(item),name])],items.indexOf(value),index=>{change(items[index]||null);draw();}).node;
    const reset=()=>{state.mastery=[];state.talents={};state.spells=[];state.random=null;state.racialWeapon='';};
    grid.append(pick('race',races,state.race,item=>{setRace(item);reset();}),pick('class',classes,state.class,item=>{state.class=item;state.specialization=null;reset();}),pick('specialization',specials,state.specialization,item=>{state.specialization=item;reset();},true),
      forms.select(t('alignment'),alignments.map(id=>[id,t(`alignment.${id}`)]),state.alignment,value=>{state.alignment=value;}).node);
    box.append(grid);const text=el('div','od2-reading');
    for(const item of [state.race,state.class,state.specialization])if(item){text.append(el('h3','',item.name));if(item.data.restrictions)text.append(...lines(item.data.restrictions));for(const [key,value] of Object.entries(item.data.limits||{}))text.append(entry(t(`limit.${key}`),value));for(const row of list(item.data.abilities).filter(row=>numeric(row.level,1)===1))text.append(entry(row.name,row.text));}
    box.append(text);
  }
  const lines=value=>String(value||'').split(/\n+/).filter(Boolean).map(line=>el('p','',line));
  const entry=(name,text)=>{const [first='',...rest]=String(text||'').split(/\n+/).filter(Boolean),node=el('div','od2-entry'),line=el('p');line.append(el('strong','',`${name}. `),doc.createTextNode(first));node.append(line,...rest.map(row=>el('p','',row)));return node;};
  function choicesStep(box){
    const data=preview(),choice=choicesOf(data),weapons=of('weapon');
    if(choice.saves.length){if(!choice.saves.includes(state.saveChoice))state.saveChoice=choice.saves[0];box.append(forms.select(`${t('builder.saveBonus')} +1`,choice.saves.map(id=>[id,t(`save.${id}`)]),state.saveChoice,value=>{state.saveChoice=value;}).node);}
    if(choice.mastery){box.append(masteryFields(forms,t,choice,weapons,state.mastery,[],()=>{}));}
    const racial=racialWeapons(choice.racialWeapon,weapons);if(racial.length){const ids=weaponIds(racial);if(!ids.has(state.racialWeapon))state.racialWeapon=racial[0].data.identifier;box.append(forms.select(t('racialWeapon'),racial.map(item=>[item.data.identifier,item.name]),state.racialWeapon,value=>{state.racialWeapon=value;}).node);}
    if(choice.talents.length){box.append(talentFields(forms,t,data,choice.talents,state.talents,()=>{}));}
  }
  function spellsStep(box){
    const rows=casterRows().filter(row=>row.circle===1&&!learnedSpells(preview(),[row.item]).length).map(row=>row.item).sort(byName),limit=3;
    const count=el('output','od2-goal'),show=()=>{count.textContent=`${state.spells.length} / ${limit}`;};
    const choose=forms.checks(t('builder.spells'),labelled(rows,t).map(([item,name])=>[item.id,name]),state.spells.map(item=>item.id),ids=>{state.spells=rows.filter(item=>ids.includes(item.id));if(state.random&&ids.includes(state.random.id))state.random=null;for(const input of choose.node.querySelectorAll('input'))input.disabled=!input.checked&&ids.length>=limit;show();});
    const lucky=el('button','od2-button',state.random?`${t('builder.randomSpell')}: ${state.random.name}`:t('builder.randomSpell'));lucky.type='button';lucky.disabled=!!state.random;
    lucky.onclick=()=>void attempt(async()=>{const free=rows.filter(item=>!state.spells.includes(item));if(!free.length)return;const [value]=await roll(`1d${free.length}`,t('builder.randomSpell'));state.random=free[value-1];draw();});
    box.append(count,choose.node,lucky);show();for(const input of choose.node.querySelectorAll('input'))input.disabled=!input.checked&&state.spells.length>=limit||input.value===state.random?.id;
  }
  function gearStep(box){
    const rich=el('button','od2-button od2-primary',t('builder.rollMoney'));rich.type='button';rich.disabled=!!state.currency;rich.onclick=()=>void attempt(async()=>{const [value]=await roll('3d6 * 10',t('money'));state.currency={po:value,pp:0,pc:0};draw();});
    const left=el('output','od2-goal'),shop=of('weapon').concat(of('ammo'),of('armor'),of('gear')).filter(item=>numeric(item.data.cost)>0),cart=el('div','od2-cart'),result=el('div','od2-shop');
    const spent=()=>state.items.reduce((sum,row)=>sum+numeric(row.data.cost)*bundles(row),0);
    const search=forms.text(t('search'),'',()=>offer(),{max:60});search.input.type='search';const kind=forms.select(t('filter'),[['',t('sheet.filterAll')],...GEAR.map(id=>[id,t(`itemType.${id}`)])],'',()=>offer());
    function offer(){
      const query=search.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),rest=purse(state.currency)-spent(),match=shop.filter(item=>(!kind.value||item.type===kind.value)&&item.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(query)).sort(byName);
      left.textContent=moneyText(Math.max(0,rest),t);
      result.replaceChildren(...labelled(match,t).map(([item,name])=>{const row=el('div','od2-shop-row'),add=el('button','od2-button','+');add.type='button';add.disabled=numeric(item.data.cost)>rest;add.setAttribute('aria-label',`${t('add')} ${name}`);
        add.onclick=()=>{const size=item.type==='ammo'?numeric(item.data.bundle,1):1,known=state.items.find(entry=>entry.id===item.id);if(known)known.quantity+=size;else state.items.push({...structuredClone(item),quantity:size});refresh();};
        row.append(el('span','',item.type==='ammo'?`${name} ×${numeric(item.data.bundle,1)}`:name),el('small','',item.data.damage||(item.data.bonus?`${t('armorShort')} +${item.data.bonus}`:'')),el('small','',moneyText(numeric(item.data.cost),t)),add);return row;}));
    }
    function refresh(){
      cart.replaceChildren(...state.items.map(item=>{const row=el('div','od2-shop-row'),drop=el('button','od2-button','−');drop.type='button';drop.setAttribute('aria-label',`${t('remove')} ${item.name}`);drop.onclick=()=>{const size=item.type==='ammo'?numeric(item.data.bundle,1):1;item.quantity-=size;if(item.quantity<=0)state.items.splice(state.items.indexOf(item),1);refresh();};row.append(el('span','',`${item.name} ×${item.quantity}`),el('small','',moneyText(numeric(item.data.cost)*bundles(item),t)),drop);return row;}));offer();
    }
    box.append(rich);if(!state.currency)return;const tools=el('div','od2-form-grid');tools.append(search.node,kind.node);box.append(left,cart,tools,result);refresh();
  }
  const DRAW={abilities:abilitiesStep,origin:originStep,choices:choicesStep,spells:spellsStep,gear:gearStep};
  const notice=el('p','od2-notice');notice.role='alert';let busy=false;
  async function attempt(task){if(busy)return;busy=true;window.setAttribute('aria-busy','true');notice.hidden=true;try{await task();}catch(error){notice.textContent=failure(error);notice.hidden=false;}finally{busy=false;window.removeAttribute('aria-busy');}}
  function draw(){
    const steps=shown();state.step=Math.min(state.step,steps.length-1);const id=steps[state.step],last=state.step===steps.length-1,nav=el('ol','od2-steps'),panel=el('div','od2-builder-panel'),foot=el('div','od2-builder-foot');
    for(const [index,step] of steps.entries()){const node=el('li','',t(`step.${step}`));if(index===state.step)node.setAttribute('aria-current','step');nav.append(node);}
    DRAW[id](panel);notice.hidden=true;
    const back=el('button','od2-button',t('back')),next=el('button','od2-button od2-primary',t(last?'builder.finish':'next'));back.type=next.type='button';back.disabled=!state.step;back.onclick=()=>{state.step--;draw();};
    next.onclick=()=>void attempt(async()=>{
      if(id==='abilities')scores();
      if(id==='choices'){const points=talentPoints({...preview(),talents:state.talents});if(choicesOf(preview()).talents.length&&points.spent>points.total)throw new RuleError('talent_points');}
      if(!last){state.step++;draw();return;}
      const base=preview(),plan={abilities:scores(),race:strip(state.race),class:strip(state.class),specialization:strip(state.specialization),alignment:state.alignment,saveChoice:state.saveChoice,mastery:state.mastery.filter(Boolean),racialWeapon:state.racialWeapon,talents:state.talents,
        spells:[...(picksSpells()?[...state.spells,...(state.random?[state.random]:[])]:[]),...learnedSpells({...base,spells:[...list(draft.spells),...state.spells]},of('spell'))].map(strip),currency:state.currency||{po:0,pp:0,pc:0},items:state.items.map(strip)};
      await commit(createCharacter(draft,plan));window.close();
    });
    const summary=preview(),hp=maximumHp(summary);foot.append(el('span','od2-builder-summary',`${t('hitPointsShort')} ${hp} · ${Object.keys(SAVES).map(key=>`${key.toUpperCase()} ${saveValue(summary,key).value}`).join(' · ')}`),back,next);
    body.replaceChildren(nav,panel,notice,foot);
  }
  draw();
}
const strip=item=>{if(!item)return null;const {source,...rest}=item;void source;return rest;};

export async function openLevelUp({doc,t,api,modal,sources,draft,commit,failure}){
  const forms=createForms({doc,t}),{el}=forms,next=levelOf(draft)+1,after={...structuredClone(draft),level:next},choice=choicesOf(after),die=hitDie(after),state={roll:die.average??null,talents:{...draft.talents},mastery:list(draft.mastery).slice(),groups:list(draft.masteryGroups).slice()};
  const books=await sources.load(['spell','weapon']),learned=learnedSpells(after,books.filter(item=>item.type==='spell'));
  const window=modal(`${t('level')} ${next}`);window.classList.add('od2-level');
  const {node,submit}=forms.form(window,t('builder.finish'),async()=>{await commit(levelUp(draft,{roll:state.roll,talents:choice.talents.length?state.talents:null,mastery:choice.mastery?state.mastery.filter(Boolean):null,masteryGroups:choice.groups?state.groups:null,spells:learned.map(strip)}));window.close();},failure);
  const box=el('div','od2-form-grid');
  if(die.average===null){
    const input=forms.number(`${t('hitDie')} 1d${die.faces}`,null,value=>{state.roll=value;lock();},{min:1,max:die.faces}),run=el('button','od2-button',`${t('roll')} 1d${die.faces}`);run.type='button';
    run.onclick=async()=>{run.disabled=true;try{state.roll=rollResult(await api.dice.roll(`1d${die.faces}`,{label:t('hitDie'),visibility:'public'},{requestId:crypto.randomUUID()})).total;input.input.value=String(state.roll);input.input.disabled=true;lock();}catch(error){run.disabled=false;const line=el('p','od2-notice',failure(error));box.append(line);}};
    box.append(input.node,run);
  }else box.append(el('p','',`${t('hitDie')} · ${die.average}`));
  const lock=()=>{submit.disabled=die.average===null&&!state.roll;submit.dataset.locked=String(submit.disabled);};
  const text=el('div','od2-reading');for(const row of newAbilities(draft,next)){const line=el('p');line.append(el('strong','',`${row.name}. `),doc.createTextNode(String(row.text).replace(/\n+/g,' ')));text.append(line);}
  if(learned.length){const line=el('p');line.append(el('strong','',`${t('spells')}. `),doc.createTextNode(learned.map(item=>item.name).sort().join(', ')));text.append(line);}
  const parts=[box];if(choice.mastery>list(draft.mastery).length||choice.groups)parts.push(masteryFields(forms,t,choice,books.filter(item=>item.type==='weapon').sort(byName),state.mastery,state.groups,()=>{}));
  if(choice.talents.length&&choice.points>talentPoints(draft).total||choice.talents.length&&talentPoints(draft).spent<choice.points)parts.push(talentFields(forms,t,after,choice.talents,state.talents,()=>{}));
  node.prepend(...parts,text);lock();
}

/** Search every marked book and take what the sheet needs. */
export async function openPicker({doc,t,modal,sources,types,add,failure}){
  const forms=createForms({doc,t}),{el}=forms,window=modal(t('picker.title'));window.classList.add('od2-picker');const body=el('div','od2-modal-body');window.append(body);
  try{await sources.refresh();}catch(error){body.append(el('p','od2-notice',failure(error)));return;}
  const rows=sources.index(types).sort(byName),several=new Set(rows.map(row=>row.source.key)).size>1,result=el('div','od2-shop'),plain=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const search=forms.text(t('search'),'',()=>draw(),{max:60}),kind=types.length>1?forms.select(t('filter'),[['',t('sheet.filterAll')],...types.map(id=>[id,t(`itemType.${id}`)])],'',()=>draw()):null,tools=el('div','od2-form-grid');search.input.type='search';tools.append(search.node,...(kind?[kind.node]:[]));
  const draw=()=>{const query=plain(search.value),match=rows.filter(row=>(!kind?.value||row.type===kind.value)&&plain(row.name).includes(query));
    result.replaceChildren(...match.map(row=>{const line=el('div','od2-shop-row'),plus=el('button','od2-button','+');plus.type='button';plus.setAttribute('aria-label',`${t('add')} ${row.name}`);plus.onclick=async()=>{plus.disabled=true;try{await add(await sources.read({packId:row.packId,id:row.id}));plus.textContent='✓';setTimeout(()=>{plus.textContent='+';},900);}catch(error){plus.title=failure(error);plus.textContent='!';}finally{plus.disabled=false;}};
      line.append(el('span','',row.name),el('small','',several?sourceName(row.source,t):t(`itemType.${row.type}`)),plus);return line;}));if(!match.length)result.append(el('p','od2-empty',t(rows.length?'noResults':'error.source_unavailable')));};
  body.append(tools,result);draw();search.input.focus();
}
