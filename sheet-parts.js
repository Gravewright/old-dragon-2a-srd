import {CONDITIONS,numeric,signed,whole,clamp,conditionsOf,takeDamage,heal,setHitPoints} from './rules.js';
import {createLists} from './sheet-list.js';
import {icon} from './icons.js';

/** -7 subtracts, +5 adds, 20 replaces. */
export function parseAmount(text){
  const match=/^\s*([+\-−]?)\s*(\d{1,7})\s*$/.exec(String(text));if(!match)return null;
  return {mode:match[1]==='+'?'add':match[1]?'subtract':'set',value:Number(match[2])};
}
export const applyAmount=(current,typed,max=1e6,min=0)=>clamp(typed.mode==='add'?current+typed.value:typed.mode==='subtract'?current-typed.value:typed.value,min,max);
export const paragraphs=text=>String(text||'').split(/\n+/).map(line=>line.trim()).filter(Boolean);

/** The pieces the character and the monster share: banner, numbers, lists, conditions and effects. */
export function createSheetParts(env){
  const {doc,t,api,root:shell,signal,storage}=env;
  const d=()=>env.draft(),can=()=>env.view().canEdit;
  const el=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  let saved={};
  const prefs={get:()=>saved,set(group,key,value){saved={...saved,[group]:{...saved[group],[key]:value}};void storage.local.set('sheet-view',saved).catch(()=>{});}};
  const lists=createLists({doc,t,signal,root:shell,locale:()=>api.i18n.locale,prefs,read:(name,nodes)=>{const modal=env.openModal(name),body=el('div','od2-modal-body od2-reading');body.append(...[nodes].flat().filter(Boolean));modal.append(body);}});
  const ready=storage.local.get('sheet-view').then(value=>{if(value&&typeof value==='object')saved=value;}).catch(()=>{});
  const column=(id,label,width,priority,always=false)=>({id,label:t(label),width,priority,always});
  const act=(node,run)=>{node.type='button';node.onclick=async event=>{event.stopPropagation();await env.act(node,event,run);};return node;};
  /** `local` controls only change what this window shows, so they answer without asking the server first. */
  function control(cls,label,run,{text,glyph,disabled=false,key,pressed,local=false}={}){
    const node=act(el('button',cls,text),run);if(local)node.onclick=event=>{event.stopPropagation();run(event);};if(glyph)node.append(icon(doc,glyph));
    if(label){node.setAttribute('aria-label',label);if(glyph||!text)node.title=label;}
    node.disabled=disabled;if(key)node.dataset.od2Key=key;if(pressed!==undefined)node.setAttribute('aria-pressed',String(pressed));return node;
  }
  /** Click a number and type -7, +5 or 20. Enter applies, Escape leaves it as it was. */
  function amount({label,text,current,apply,key,options,disabled=!can(),cls=''}){
    const host=el('span',`od2-amount ${cls}`),show=control('od2-amount-value',`${label} · ${text}`,()=>open(),{text,disabled,key,local:true});host.append(show);
    function open(){
      if(host.dataset.open)return;host.dataset.open='true';const release=env.hold();let done=false,extra=null;
      const input=el('input');input.type='text';input.inputMode='text';input.maxLength=8;input.value=String(current);input.setAttribute('aria-label',label);input.dataset.od2Key=key;input.autocomplete='off';
      const finish=accept=>{
        if(done)return;const typed=accept?parseAmount(input.value):null;
        if(accept&&!typed){input.setAttribute('aria-invalid','true');return;}
        done=true;release();delete host.dataset.open;
        if(typed&&!(typed.mode==='set'&&typed.value===numeric(current)))apply(typed,extra?.options?.());else{panel?.remove();host.replaceChildren(show);show.focus();}
      };
      let panel=null;
      const refresh=()=>{
        input.removeAttribute('aria-invalid');if(!options)return;const typed=parseAmount(input.value);
        if(typed?.mode==='subtract'&&!panel){panel=el('div','od2-amount-options');extra=options(panel);const confirm=el('button','od2-button',t('apply'));confirm.type='button';confirm.onclick=()=>finish(true);panel.append(confirm);(host.closest('.od2-hp')||host).append(panel);panel.addEventListener('keydown',keys);panel.addEventListener('focusout',leave);}
        else if(typed?.mode!=='subtract'&&panel){panel.remove();panel=null;extra=null;}
      };
      const keys=event=>{if(event.key==='Enter'&&event.target.tagName!=='BUTTON'){event.preventDefault();event.stopPropagation();finish(true);}else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish(false);}};
      const leave=event=>{const next=event.relatedTarget;if(done||next&&(host.contains(next)||panel?.contains(next)))return;queueMicrotask(()=>{if(!done&&!host.contains(doc.activeElement)&&!panel?.contains(doc.activeElement))finish(!!parseAmount(input.value));});};
      input.oninput=refresh;input.addEventListener('keydown',keys);input.addEventListener('focusout',leave);
      host.replaceChildren(input);input.focus();input.select();
    }
    return host;
  }
  /** A number of the sheet: read with one accessor, written through one change of the draft. */
  const number=(label,value,write,{text,max=1e6,min=0,key,cls}={})=>amount({label,text:text??String(value),current:value,key,cls,apply:typed=>env.mutate(data=>write(data,Math.trunc(applyAmount(value,typed,max,min))))});
  async function toChat(name,lines){const text=[name,...lines].join('\n');await api.chat.send({text:text.length>1990?`${text.slice(0,1989)}…`:text});}
  const toggleCell=(label,value,run,disabled,key)=>control('od2-dot',label,run,{pressed:value,disabled,key});
  function pips(value,max,label,set,key){
    const box=el('span','od2-pips');box.setAttribute('role','group');box.setAttribute('aria-label',`${label} ${value} / ${max}`);
    for(let index=0;index<Math.min(max,12);index++){const target=index<value?index:index+1;box.append(control('od2-pip',`${label}: ${target} / ${max}`,()=>set(target),{pressed:index<value,disabled:!can(),key:`${key}-${index}`}));}
    if(max>12)box.append(el('span','',`${value}/${max}`));return box;
  }

  // ---- banner: the image, the name and the sheet's own buttons
  function banner({title,name,line,actions}){
    const box=el('header','od2-header'),view=env.view(),identity=el('p','od2-identity-line'),row=el('div','od2-character-actions'),image=view.portraitUrl||view.tokenUrl;
    if(image){const picture=el('img','od2-portrait');picture.src=image;picture.alt='';picture.style.objectPosition=env.portraitPosition();box.append(picture);box.classList.add('od2-header--portrait');}
    if(name)box.append(name);else box.append(el('h2','',title));
    for(const part of line)if(String(part||'').trim())identity.append(el('span','',String(part)));
    row.append(...actions.filter(Boolean));box.append(identity,row,env.saveStatus());return box;
  }
  function headButton(label,run,{glyph,data={},...options}={}){
    const node=control(`od2-head-button${glyph?'':' od2-head-text'}`,label,run,glyph?{glyph,...options}:{text:label,...options});Object.assign(node.dataset,data);return node;
  }
  function vital(label,value,{rows,run,data,short}={}){
    const box=el('span','od2-vital'),node=run?control('od2-roll',`${t(label)} ${value}`,run,{text:value,disabled:!can()}):el('b','',value);if(rows){if(!run)node.tabIndex=0;lists.sources(node,rows);}if(data)node.dataset.od2Vital=box.dataset.cell=data;
    box.append(el('small','',t(short||label)),node);box.setAttribute('aria-label',`${t(label)} ${value}`);return box;
  }
  function hitPoints(type){
    const bar=d().bars?.bar_1||{},value=whole(bar.value),max=whole(bar.max),box=el('span','od2-vital od2-hp'),row=el('span','od2-vital-line'),meter=el('span','od2-hp-bar');
    meter.style.setProperty('--od2-hp',`${max?clamp(value/max*100,0,100):0}%`);if(max&&value<=max/4)meter.classList.add('od2-low');
    const shown=amount({label:t('hitPoints'),text:`${value} / ${max}`,current:value,key:'hp',apply:typed=>env.mutate(data=>{
      if(typed.mode==='add')heal(data,typed.value);else if(typed.mode==='subtract')takeDamage(data,typed.value,type);else{const next=Math.min(max,typed.value);if(next<value)takeDamage(data,value-next,type);else heal(data,next-value);}})});
    shown.dataset.od2Hp='';meter.append(shown);row.append(meter);box.append(el('small','',t('hitPoints')),row);return box;
  }
  const line=(label,...nodes)=>{const box=el('div','od2-side-line');box.append(el('span','',label),...nodes);return box;};

  // ---- conditions and effects, the same on every sheet
  function conditionChips(all){
    const active=conditionsOf(d()),own=new Set(d().conditions||[]),chips=el('span','od2-chips');chips.setAttribute('role','group');chips.setAttribute('aria-label',t('conditions'));
    for(const id of CONDITIONS)if(all||active.has(id))chips.append(control('od2-chip',t(`condition.${id}`),()=>env.mutate(data=>{const next=new Set(data.conditions||[]);if(next.has(id))next.delete(id);else next.add(id);data.conditions=[...next];}),{text:t(`condition.${id}`),pressed:active.has(id),disabled:!can()||active.has(id)&&!own.has(id),key:`condition-${id}`}));
    return chips.childElementCount?chips:null;
  }
  const EFFECT_KEYS=[['armorBonus','armorShort'],['attackBonus','attack'],['damageBonus','damage'],['saveBonus','saveShort'],['moveBonus','movementShort']];
  const effectText=data=>EFFECT_KEYS.filter(([key])=>numeric(data?.[key])).map(([key,label])=>`${t(label)} ${signed(data[key])}`).join(' · ');

  // ---- drawing keeps the reader's place: scroll, focus and half-typed search
  const scroller=()=>['.od2-content','.od2-frame','.od2-tabs'].map(selector=>shell.querySelector(selector));
  function redraw(build){
    lists.closeMenu(false);lists.hideTip();
    const prior=scroller().map(node=>node?[node.scrollTop,node.scrollLeft]:null),focused=shell.contains(doc.activeElement)?doc.activeElement:null,row=focused?.closest('[data-od2-row]')?.dataset.od2Row,key=focused?.dataset.od2Key,label=focused?.getAttribute('aria-label'),selection=focused?.tagName==='INPUT'&&['search','text'].includes(focused.type)?[focused.selectionStart,focused.selectionEnd]:null;
    build();
    scroller().forEach((node,index)=>{if(node&&prior[index])[node.scrollTop,node.scrollLeft]=prior[index];});
    if(focused&&!focused.isConnected){
      const scope=row?[...shell.querySelectorAll('[data-od2-row]')].find(node=>node.dataset.od2Row===row):shell;
      const next=key?shell.querySelector(`[data-od2-key="${CSS.escape(key)}"]`):label?[...scope?.querySelectorAll('button,input,select,textarea')||[]].find(node=>node.getAttribute('aria-label')===label):null;
      const target=next&&!next.disabled?next:scope?.querySelector?.('.od2-line-name');target?.focus({preventScroll:true});if(selection&&target===next&&next?.setSelectionRange)try{next.setSelectionRange(...selection);}catch{/* Inputs without a text selection keep the focus only. */}
    }
  }
  return {el,d,can,lists,ready,column,control,amount,number,toChat,toggleCell,pips,banner,headButton,vital,hitPoints,line,conditionChips,effectText,redraw};
}
