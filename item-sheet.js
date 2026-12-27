import {CONDITIONS,clamp,list,numeric,object,signed,validDice,whole} from './rules.js';
import {createSheetParts,paragraphs} from './sheet-parts.js';
import {createForms} from './forms.js';
import {moneyText} from './builder-ui.js';

const LISTS=['divina','arcana','ilusionista','necromante'],same=prefix=>ids=>ids.map(id=>[id,`${prefix}.${id}`]);
const size=same('size')(['small','medium','large']),damageTypes=same('damage')(['slashing','piercing','bludgeoning']);
const amount=(key,label,more={})=>({key,label,kind:'number',...more}),text=(key,label,more={})=>({key,label,kind:'text',...more}),dice=(key,label)=>({key,label,kind:'dice'}),flag=(key,label)=>({key,label,kind:'check'}),choice=(key,label,options)=>({key,label,kind:'select',options});
const COMMON=[amount('load','load',{min:0,step:0.5}),amount('cost','cost',{min:0,money:true})];
const BONUS=[amount('attackBonus','attack',{sign:true}),amount('damageBonus','damage',{sign:true}),amount('armorBonus','armorClass',{sign:true}),amount('saveBonus','item.saves',{sign:true})];
/** What each kind of document keeps. The reading view and the form come from the same table. */
export const FIELDS={
  weapon:[dice('damage','damage'),choice('attack','attack.mode',[['melee','attack.melee'],['thrown','attack.thrown'],['shot','item.shot']]),choice('size','size',size),amount('range','range',{min:0,unit:'m'}),text('ammo','itemType.ammo'),amount('magicBonus','item.magicBonus',{sign:true}),...COMMON,{key:'damageTypes',label:'item.damageType',kind:'checks',options:damageTypes},...['twoHanded','versatile','polearm','reload','mounted','brace'].map(id=>flag(id,`item.${id}`))],
  ammo:[dice('damage','damage'),text('launcher','item.launcher'),amount('magicBonus','item.magicBonus',{sign:true}),amount('bundle','item.bundle',{min:1}),amount('cost','cost',{min:0,money:true}),{key:'damageTypes',label:'item.damageType',kind:'checks',options:damageTypes}],
  armor:[choice('category','category',same('armor')(['light','medium','heavy','shield'])),amount('bonus','armorClass',{sign:true}),amount('magicBonus','item.magicBonus',{sign:true}),choice('material','item.material',same('material')(['leather','metal','wood'])),...COMMON],
  gear:[choice('category','category',same('gear')(['gear','container','transport','siege','ship'])),amount('weight','load',{min:0,step:0.5}),amount('loadBonus','item.loadBonus',{min:0,sign:true}),amount('cost','cost',{min:0,money:true})],
  magic:[choice('category','category',same('magic')(['sword','weapon','armor','potion','scroll','ring','wand','wondrous'])),dice('healing','healing'),text('charges','item.charges'),...BONUS,...COMMON,flag('chaotic','item.chaotic')],
  spell:[...LISTS.map(id=>({key:id,label:`list.${id}`,kind:'circles'})),text('range','range'),text('duration','duration'),text('save','spell.save'),choice('saveType','item.saveType',[['','target.none'],...same('save')(['jpd','jpc','jps'])]),choice('saveEffect','item.saveEffect',[['','target.none'],...same('effect')(['nega','reduz','evita'])]),dice('roll','roll.formula'),choice('rollKind','item.rollKind',[['damage','damage'],['healing','healing']]),flag('reversible','item.reversible')],
  effect:[...BONUS,amount('moveBonus','movement',{sign:true,unit:'m'}),choice('condition','condition',[['','target.none'],...same('condition')(CONDITIONS)]),amount('rounds','rounds',{min:0})],
  race:[amount('movement','movement',{min:0,unit:'m'}),amount('infravision','infravision',{min:0,unit:'m'}),text('alignment','alignment')],
  class:[],specialization:[text('base','class')],
};
const circles=value=>list(value).join(', '),readCircles=value=>[...new Set((String(value).match(/\d+/g)||[]).map(Number).filter(row=>row>=1&&row<=9))].sort((a,b)=>a-b);

/** The value a person reads, or nothing when the field says nothing. */
export function shownValue(field,data,t){
  const value=field.kind==='circles'?object(data.lists)[field.key]:data[field.key];
  if(field.kind==='circles')return circles(value);if(field.kind==='check')return value?'✓':'';
  if(field.kind==='checks')return list(value).map(id=>t(field.options.find(row=>row[0]===id)?.[1]||id)).join(', ');
  if(field.kind==='select'){const row=field.options.find(option=>option[0]===value);return value&&row?t(row[1]):'';}
  if(field.kind==='number'){if(!numeric(value))return '';return field.money?moneyText(numeric(value),t):`${field.sign?signed(value):value}${field.unit?` ${field.unit}`:''}`;}
  const written=String(value??'');return field.key==='base'?written.charAt(0).toUpperCase()+written.slice(1):written;
}
function fieldControls({t,forms,type,data,write}){
  const grid=forms.el('div','od2-form-grid'),wide=[];
  for(const field of FIELDS[type]||[]){
    const label=t(field.label),value=data[field.key],set=next=>write(row=>{row[field.key]=next;});
    if(field.kind==='number'){const node=forms.number(field.money?`${label} (${t('coin.pc')})`:field.unit?`${label} (${field.unit})`:label,value??'',next=>set(next??0),{min:field.min??-100,max:1e7,step:field.step||1}).node;grid.append(node);}
    else if(field.kind==='select')grid.append(forms.select(label,field.options.map(([id,key])=>[id,t(key)]),value??field.options[0][0],set).node);
    else if(field.kind==='check')wide.push(forms.check(label,value,set).node);
    else if(field.kind==='checks')wide.unshift(forms.checks(label,field.options.map(([id,key])=>[id,t(key)]),list(value),set).node);
    else if(field.kind==='circles')grid.append(forms.text(label,circles(object(data.lists)[field.key]),next=>write(row=>{row.lists={...object(row.lists)};const found=readCircles(next);if(found.length)row.lists[field.key]=found;else delete row.lists[field.key];}),{max:20}).node);
    else{const control=forms.text(label,value??'',next=>{const typed=next.trim();if(field.kind==='dice'){const ok=!typed||validDice(typed);if(ok)control.input.removeAttribute('aria-invalid');else control.input.setAttribute('aria-invalid','true');if(!ok)return;}set(typed);},{max:field.kind==='dice'?40:300});grid.append(control.node);}
  }
  const flags=forms.el('div','od2-checks od2-flags');for(const node of wide)(node.tagName==='FIELDSET'?grid:flags).append(node);
  return flags.childElementCount?[grid,flags]:[grid];
}
const readingText=(forms,data)=>paragraphs(data.description).map(line=>forms.el('p','',line));
function facts(t,forms,type,data){
  const box=forms.el('dl','od2-facts');for(const field of FIELDS[type]||[]){const value=shownValue(field,data,t);if(!value||data.save&&['saveType','saveEffect'].includes(field.key))continue;const row=forms.el('div');row.append(forms.el('dt','',t(field.label)),forms.el('dd','',value));box.append(row);}return box;
}

/** One owned document of a sheet, in its own window. */
export function itemWindow({doc,t,modal,canEdit,read,write}){
  const item=read();if(!item)return;const window=modal(item.name),forms=createForms({doc,t}),body=forms.el('div','od2-modal-body');window.append(body);
  if(!canEdit){body.append(facts(t,forms,item.type,item.data),...readingText(forms,item.data));return;}
  const row=forms.el('div','od2-form-grid');row.append(forms.text(t('name'),item.name,value=>{if(value.trim())write(entry=>{entry.name=value.trim();});},{max:120}).node);
  if(listed(item.type))row.append(forms.number(t('quantity'),numeric(item.quantity,1),value=>{if(value!==null)write(entry=>{entry.quantity=Math.max(0,whole(value));});},{min:0,max:1e6}).node);
  body.append(row,...fieldControls({t,forms,type:item.type,data:item.data,write:change=>write(entry=>{entry.data={...object(entry.data)};change(entry.data);})}),forms.text(t('details'),item.data?.description,value=>write(entry=>{entry.data={...object(entry.data),description:value};}),{long:true}).node);
  const last=forms.el('button','od2-button od2-primary',t('close'));last.type='button';last.onclick=()=>window.close();body.append(last);
}
const listed=type=>['weapon','ammo','armor','gear','magic'].includes(type);

/** Documents of the table: they open to be read, and the pencil opens their fields. */
export function createItemSheet(env){
  const {doc,t,root:shell,type}=env,parts=createSheetParts(env),forms=createForms({doc,t}),{el,d,can,ready}=parts;
  const empty=!Object.keys(object(env.view().data)).length;let edit=empty&&can();
  function header(){
    const name=edit?(()=>{const box=el('label','od2-name'),input=el('input');input.value=env.name();input.maxLength=120;input.setAttribute('aria-label',t('name'));input.dataset.od2Key='name';input.oninput=()=>env.rename(input.value);box.append(input);return box;})():null;
    return parts.banner({title:env.name(),name,line:[t(`itemType.${type}`)],actions:[parts.headButton(t('sheet.editMode'),()=>{edit=!edit;env.render();},{glyph:'pencil',disabled:!can(),pressed:edit,key:'mode',local:true,data:{od2EditMode:''}})]});
  }
  /** Experience, base attack, saves, hit dice and spell slots of each level. */
  function levelTable(){
    const rows=list(d().levels),width=Math.max(0,...rows.map(row=>list(row.slots).reduce((last,value,index)=>value?index+1:last,0))),table=el('table','od2-level-table'),head=el('tr'),body=el('tbody');if(!rows.length)return null;
    for(const label of [t('level'),t('xp'),t('hitPointsShort'),'BA','JP',...Array.from({length:width},(_,index)=>`${index+1}º`)]){const cell=el('th','',label);cell.scope='col';head.append(cell);}
    rows.forEach((row,index)=>{const line=el('tr');for(const value of [index+1,env.api.i18n.number(numeric(row.xp)),row.hp,signed(row.ba),row.jp,...Array.from({length:width},(_,at)=>list(row.slots)[at]||'—')])line.append(el('td','',String(value??'')));body.append(line);});
    const thead=el('thead');thead.append(head);table.append(thead,body);const box=el('div','od2-table-scroll');box.append(table);return box;
  }
  const section=(title,...nodes)=>{const box=el('section','od2-group');box.append(el('h3','',title),...nodes);return box;};
  function abilities(){
    const rows=list(d().abilities);if(!edit)return rows.map(row=>{const box=section(row.name,...paragraphs(row.text).map(line=>el('p','',line)));if(whole(row.level)>1)box.firstChild.append(el('small','',`${t('level')} ${row.level}`));for(const step of list(row.improves))box.append(el('p','',`${t('level')} ${step.level}: ${step.text}`));return box;});
    const change=(index,run)=>env.quiet(data=>{data.abilities=list(data.abilities).map((row,at)=>{if(at!==index)return row;const next={...row};run(next);return next;});});
    return [...rows.map((row,index)=>{const box=el('fieldset','od2-form-grid');box.append(el('legend','',row.name),forms.text(t('name'),row.name,value=>change(index,next=>{next.name=value;})).node,forms.number(t('level'),whole(row.level,1),value=>{if(value)change(index,next=>{next.level=clamp(value,1,30);});},{min:1,max:30}).node,forms.text(t('details'),row.text,value=>change(index,next=>{next.text=value;}),{long:true}).node,
      parts.control('od2-button',`${t('remove')} · ${row.name}`,()=>env.mutate(data=>{data.abilities=list(data.abilities).filter((_,at)=>at!==index);}),{text:t('remove')}));return box;}),
      parts.control('od2-button',null,()=>env.mutate(data=>{data.abilities=[...list(data.abilities),{id:crypto.randomUUID(),level:1,name:t('ability.new'),text:'',improves:[]}];}),{text:t('ability.add'),key:'add-ability'})];
  }
  function content(){
    const box=el('div','od2-content od2-item-content'),data=d(),build=['race','class','specialization'].includes(type);
    if(edit){box.append(...fieldControls({t,forms,type,data,write:change=>env.quiet(change)}),forms.text(t('details'),data.description,value=>env.quiet(row=>{row.description=value;}),{long:true}).node);}
    else{const known=facts(t,forms,type,data);if(known.childElementCount)box.append(known);box.append(...readingText(forms,data));}
    if(build){const limits=object(data.limits);if(!edit){for(const id of ['weapons','armors','magicItems'])if(limits[id])box.append(section(t(`limit.${id}`),el('p','',limits[id])));if(data.restrictions)box.append(section(t('limit.restrictions'),...paragraphs(data.restrictions).map(line=>el('p','',line))));const levels=levelTable();if(levels)box.append(levels);}box.append(...abilities());if(!edit)for(const row of list(data.talents))if(row.text)box.append(section(row.name,...paragraphs(row.text).map(line=>el('p','',line))));}
    if(!box.childElementCount)box.append(el('p','od2-empty',t('empty')));return box;
  }
  return {ready,render(notice){parts.redraw(()=>{shell.classList.add('od2-board','od2-item-sheet');shell.classList.toggle('od2-editing',edit);const frame=el('main','od2-frame');frame.append(content());shell.replaceChildren(header(),notice,frame);});}};
}
