import {derive,list,numeric,object,signed,validDice,whole,clamp} from './rules.js';
import {createSheetParts,applyAmount,paragraphs} from './sheet-parts.js';
import {createForms} from './forms.js';

const SIZES=['tiny','small','medium','large','huge','colossal'],MOVES=['walk','climb','swim','fly','burrow'];

/** The monster fits on one page: numbers, attacks, abilities and what is changing it. */
export function createMonsterSheet(env){
  const {doc,t,api,root:shell,actions}=env,parts=createSheetParts(env),forms=createForms({doc,t}),{el,d,can,lists,ready,column,control,amount,toChat,toggleCell,vital,hitPoints}=parts;
  let edit=false,shown;
  const replace=(key,index,run)=>env.quiet(data=>{data[key]=list(data[key]).map((row,at)=>{if(at!==index)return row;const next={...row};run(next);return next;});}),drop=(key,index)=>env.mutate(data=>{data[key]=list(data[key]).filter((_,at)=>at!==index);});
  const append=(key,row)=>{env.mutate(data=>{data[key]=[...list(data[key]),row];});openRow(key,list(d()[key]).length-1);};
  const roll=(label,text,run)=>control('od2-roll',label,run,{text,disabled:!can()}),bonusText=value=>value?` ${signed(value)}`:'';
  const tools=(key,index,name)=>()=>[control('od2-tool',`${t('edit')} · ${name}`,()=>openRow(key,index),{glyph:'pencil'}),control('od2-tool',`${t('sheet.delete')} · ${name}`,()=>drop(key,index),{glyph:'trash'})];
  const menu=(key,index,name,lines)=>()=>[can()&&{id:'edit',label:t('edit'),run:()=>env.act(null,null,()=>openRow(key,index))},{id:'chat',label:t('sheet.toChat'),run:()=>env.act(null,null,()=>toChat(name,lines))},can()&&{id:'delete',label:t('sheet.delete'),run:()=>drop(key,index)}];
  /** One window for one attack or ability; the sheet behind follows when it closes. */
  function openRow(key,index){
    const row=list(d()[key])[index];if(!row)return;const window=env.openModal(row.name),body=el('div','od2-modal-body'),grid=el('div','od2-form-grid'),set=(name,value)=>replace(key,index,next=>{next[name]=value;});window.append(body);
    const rolled=(label,name)=>{const field=forms.text(label,row[name]||'',value=>{const typed=value.trim();if(typed&&!validDice(typed))field.input.setAttribute('aria-invalid','true');else{field.input.removeAttribute('aria-invalid');set(name,typed);}},{max:40});return field.node;};
    grid.append(forms.text(t('name'),row.name,value=>set('name',value)).node);
    if(key==='attacks'){
      grid.append(forms.number(t('attack.times'),whole(row.times,1),value=>{if(value)set('times',value);},{min:1,max:20}).node,forms.number(t('attack'),whole(row.bonus),value=>set('bonus',value||0),{min:-20,max:40}).node,rolled(t('damage'),'damage'),forms.text(t('effect'),row.effect||'',value=>set('effect',value)).node);body.append(grid,forms.check(t('attack.ownWeapon'),row.weapon,value=>set('weapon',value)).node);
      if(row.weapon)grid.append(forms.number(t('attack.weaponBonus'),whole(row.weaponBonus),value=>set('weaponBonus',value||0),{min:-20,max:40}).node);
    }else{
      grid.append(forms.select(t('spell.save'),[['',t('target.none')],...['jpd','jpc','jps'].map(id=>[id,t(`save.${id}`)])],row.save||'',value=>set('save',value)).node,rolled(t('damage'),'damage'),forms.number(t('usesPerDay'),row.uses||'',value=>set('uses',value||0),{min:0,max:100}).node);
      body.append(grid,forms.check(t('ability.half'),row.half,value=>set('half',value)).node,forms.check(t('ability.last'),row.last,value=>set('last',value)).node,forms.text(t('details'),row.text||'',value=>set('text',value),{long:true}).node);
    }
    window.addEventListener('close',()=>env.render(),{once:true});
  }
  function attacks(){
    return list(d().attacks).map((row,index)=>{
      const times=whole(row.times,1),lines=[row.text||`${times} × ${row.name} ${signed(row.bonus)}`],damage=row.damage?`${row.damage}${bonusText(shown.damageBonus)}`:row.weapon?`${t('itemType.weapon')}${bonusText(whole(row.weaponBonus))}`:'';
      return {id:`attack-${index}`,name:times>1?`${times} × ${row.name}`:row.name,sub:'',tags:new Set(),cells:{hit:roll(`${t('attack')} · ${row.name}`,signed(whole(row.bonus)+shown.attackBonus),()=>actions.monsterAttack(row)),damage,effect:row.effect||''},plain:{hit:signed(whole(row.bonus)+shown.attackBonus)},
        use:can()?event=>env.act(null,event,()=>actions.monsterAttack(row)):null,detail:()=>[el('p','',lines[0])],tools:tools('attacks',index,row.name),menu:menu('attacks',index,row.name,lines)};
    });
  }
  function abilities(){
    return list(d().abilities).map((row,index)=>{
      const max=whole(row.uses),left=max?clamp(max-whole(object(d().used)[row.name]),0,max):0,lines=paragraphs(row.text);
      return {id:`ability-${index}`,name:row.name,sub:'',search:row.text,tags:new Set(),off:!!max&&!left,cells:{damage:row.damage||'',save:row.save?`${row.save.toUpperCase()}${row.half?' ½':''}`:'',
        uses:max?amount({label:`${t('uses')} · ${row.name}`,text:`${left}/${max}`,current:left,key:`use-${index}`,apply:typed=>env.mutate(data=>{data.used={...object(data.used),[row.name]:max-clamp(Math.trunc(applyAmount(left,typed)),0,max)};})}):null},
        use:can()&&(row.damage||max)&&(!max||left)?event=>env.act(null,event,()=>actions.monsterAbility(row)):null,detail:()=>lines.map(line=>el('p','',line)),tools:tools('abilities',index,row.name),menu:menu('abilities',index,row.name,lines)};
    });
  }
  function effects(){
    return list(d().effects).map(entry=>({id:entry.id,entryId:entry.id,name:entry.name,sub:'',off:entry.enabled===false,tags:new Set(),cells:{bonus:[parts.effectText(entry.data),entry.data?.condition?t(`condition.${entry.data.condition}`):''].filter(Boolean).join(' · '),rounds:whole(entry.data?.rounds)||null,
      active:toggleCell(`${t('sheet.active')} · ${entry.name}`,entry.enabled!==false,()=>env.mutate(data=>{const row=data.effects.find(item=>item.id===entry.id);if(row)row.enabled=row.enabled===false;}),!can(),`effect-${entry.id}`)},use:can()?event=>env.act(null,event,()=>env.editOwned('effects',entry.id)):null,detail:()=>paragraphs(entry.data?.description).map(line=>el('p','',line)),
      tools:()=>[control('od2-tool',`${t('edit')} · ${entry.name}`,()=>env.editOwned('effects',entry.id),{glyph:'pencil'}),control('od2-tool',`${t('sheet.delete')} · ${entry.name}`,()=>remove(entry.id),{glyph:'trash'})],menu:()=>[can()&&{id:'edit',label:t('edit'),run:()=>env.act(null,null,()=>env.editOwned('effects',entry.id))},can()&&{id:'delete',label:t('sheet.delete'),run:()=>remove(entry.id)}]}));
  }
  const remove=id=>env.mutate(data=>{data.effects=list(data.effects).filter(row=>row.id!==id);});
  const movement=()=>MOVES.filter(id=>numeric(object(d().movement)[id])).map(id=>`${d().movement[id]} m${id==='walk'?'':` ${t(`move.${id}`)}`}`);
  function side(){
    const aside=el('div','od2-core-side'),box=el('section','od2-traits'),dl=el('dl'),row=(label,value)=>{const text=String(value??'').trim();if(!text||text==='0')return;const line=el('div');line.append(el('dt','',t(label)),el('dd','',text));dl.append(line);},data=d();
    row('movement',movement().join(' · '));row('hitDice',data.dvText);row('xp',numeric(data.xp)?api.i18n.number(numeric(data.xp)):'');row('armor.other',list(data.acAlt).join(', '));row('encounter',data.encounter);row('lair',data.lair);row('treasure',data.treasure);row('habitat',data.habitat);
    box.append(el('h3','',t('sheet.traits')),dl);aside.append(box);
    if(String(data.notes||'').trim()){const notes=el('section','od2-traits');notes.append(el('h3','',t('sheet.notes')),...paragraphs(data.notes).map(line=>el('p','',line)));aside.append(notes);}return aside;
  }
  /** Every number the book prints, open to change. */
  function fields(){
    const data=d(),box=el('section','od2-group'),grid=el('div','od2-form-grid'),number=(label,key,options)=>forms.number(t(label),data[key]??'',value=>env.quiet(row=>{row[key]=value??0;}),options).node,text=(label,key)=>forms.text(t(label),data[key]??'',value=>env.quiet(row=>{row[key]=value;})).node;
    grid.append(number('armorClass','ac',{min:0,max:60}),number('save.jp','jp',{min:0,max:30}),number('morale','morale',{min:0,max:12}),forms.number(t('hp.max'),shown.hp.max,value=>{if(value)env.quiet(row=>{row.bars={...row.bars,bar_1:{value:Math.min(value,whole(row.bars?.bar_1?.value,value)),max:value}};});},{min:1,max:1e6}).node,number('xp','xp',{min:0,max:1e7}),text('hitDice','dvText'),text('concept','concept'),
      forms.select(t('size'),SIZES.map(id=>[id,t(`size.${id}`)]),data.size||'medium',value=>env.quiet(row=>{row.size=value;})).node,forms.select(t('alignment'),['law','neutral','chaos'].map(id=>[id,t(`alignment.${id}`)]),data.alignment||'neutral',value=>env.quiet(row=>{row.alignment=value;})).node,
      ...MOVES.map(id=>forms.number(`${t(id==='walk'?'movement':`move.${id}`)} (m)`,object(data.movement)[id]??'',value=>env.quiet(row=>{row.movement={...object(row.movement)};if(value)row.movement[id]=value;else delete row.movement[id];}),{min:0,max:1000}).node),
      text('encounter','encounter'),text('lair','lair'),text('treasure','treasure'),text('habitat','habitat'),forms.text(t('sheet.notes'),data.notes??'',value=>env.quiet(row=>{row.notes=value;}),{long:true}).node);
    box.append(grid);return box;
  }
  function header(){
    const data=d(),name=edit?(()=>{const box=el('label','od2-name'),input=el('input');input.value=env.name();input.maxLength=120;input.setAttribute('aria-label',t('name'));input.dataset.od2Key='name';input.oninput=()=>env.rename(input.value);box.append(input);return box;})():null;
    return parts.banner({title:env.name(),name,line:[data.concept,data.size?t(`size.${data.size}`):'',data.alignment?t(`alignment.${data.alignment}`):''],actions:[parts.headButton(t('reaction'),()=>actions.reaction(),{disabled:!can(),key:'reaction'}),
      parts.headButton(t('sheet.editMode'),()=>{edit=!edit;env.render();},{glyph:'pencil',disabled:!can(),pressed:edit,key:'mode',local:true,data:{od2EditMode:''}}),edit&&parts.headButton(t('token.options'),env.openToken,{key:'token'})]});
  }
  function vitals(){
    const box=el('section','od2-vitals');box.setAttribute('aria-label',t('sheet.summary'));
    box.append(vital('armorClass',String(shown.ac),{data:'ac',short:'armorShort'}),hitPoints('monster'),vital('save.jp',String(shown.jp),{run:()=>actions.monsterSave(),data:'jp',short:'save.short.jp'}),vital('morale',String(whole(d().morale,7)),{run:()=>actions.morale(),data:'morale',short:'moraleShort'}),vital('movement',`${numeric(object(d().movement).walk)||numeric(Object.values(object(d().movement))[0])} m`,{data:'movement',short:'movementShort'}));return box;
  }
  function panel(){
    const box=el('div','od2-tab-content od2-core-list'),chips=parts.conditionChips(edit);if(chips){const strip=el('div','od2-status');strip.append(chips);box.append(strip);}
    if(edit){const add=el('div','od2-tab-facts');add.append(...[['attacks','attack.add',{name:t('attack'),times:1,bonus:0,damage:'1d6',effect:'',weapon:false}],['abilities','ability.add',{name:t('ability.new'),text:''}]].map(([key,label,row])=>control('od2-button',null,()=>append(key,{...row}),{text:t(label),key:`add-${key}`})),control('od2-button',null,()=>env.create('effect',t('itemType.effect')),{text:t('effect.add'),key:'add-effect'}));box.append(fields(),add);}
    const view=(id,sections,columns)=>box.append(lists.list(id,{sections,columns,edit,move:null}));
    view('attacks',[{id:'attacks',title:t('sheet.attacks'),rows:attacks()}],[column('hit','attack',52,5),column('damage','damage',96,4),column('effect','effect',110,1)]);
    view('abilities',[{id:'abilities',title:t('abilities.special'),rows:abilities()}],[column('damage','damage',84,3),column('save','spell.save',60,2),column('uses','uses',50,4)]);
    if(edit||list(d().effects).length)view('effects',[{id:'effects',title:t('effects'),rows:effects()}],[column('bonus','sheet.value',150,2),column('rounds','rounds',70,1),column('active','sheet.active',50,3)]);return box;
  }
  function render(notice){
    shown=derive(d(),'monster');
    parts.redraw(()=>{
      shell.classList.add('od2-board','od2-character','od2-monster');shell.classList.toggle('od2-editing',edit);const frame=el('main','od2-frame'),content=el('div','od2-content'),core=el('div','od2-core');content.dataset.od2Panel='monster';content.tabIndex=-1;
      core.append(side(),panel());content.append(core);frame.append(vitals(),content);shell.replaceChildren(header(),notice,frame);lists.fit();lists.watch(content);
    });
  }
  return {render,ready,reveal(_path,id){env.render();shell.querySelector(`[data-entry-id="${CSS.escape(id)}"]`)?.scrollIntoView({block:'nearest'});}};
}
