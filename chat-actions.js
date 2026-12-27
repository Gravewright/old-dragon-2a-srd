import {createForms} from './forms.js';
import {changeSheet,sceneOf,sceneTokens} from './actions.js';
import {insideArea,mapScale,tokenBox} from './area-template.js';
import {parseLabel,rollLabel,rollResult,sameTarget} from './rolls.js';
import {attackOutcome,derive,exhausted,heal,numeric,reactionBand,saveValue,takeDamage,testOutcome,whole} from './rules.js';

const FACTORS=[[0,'factor.none'],[0.5,'factor.half'],[1,'factor.full'],[2,'factor.double']];
/** Half damage rounds down; a hit that reaches somebody is never less than 1. */
export const scaled=(amount,factor)=>factor<=0?0:amount<=0?0:Math.max(1,Math.floor(amount*factor));

/** What a chat roll means at this table: outcomes for everybody, and damage or healing to hand out. */
export function createChatActions({api,signal,chatRolls,words,t,openModal}){
  const seen=new Set();let doc=null,role='player';
  const el=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  const sheet=token=>api.actors.sheet(token.actorId,{tokenId:token.id});

  /** Tokens under a marker that carries the name of the spell. */
  async function marked(scene,tokens,name){
    if(!name)return new Set();
    try{const [maps,layers]=await Promise.all([api.maps.state(),api.maps.layers({mapId:scene})]),map=(maps.maps||[]).find(row=>row.id===scene),scale=mapScale(map),areas=(layers.markers||[]).filter(row=>sameTarget(row.title,name)&&row.origin);
      return new Set(tokens.filter(token=>areas.some(marker=>insideArea(marker,tokenBox(token,scale)))).map(token=>token.id));}catch{return new Set();}
  }
  async function apply(message,info,total){
    const scene=await sceneOf(api,{sceneId:message.sceneId}).catch(()=>null),all=(await sceneTokens(api,scene)).filter(token=>role==='gm'||token.canControl);
    const rows=all.length?all.map(token=>({key:token.id,name:token.name||t('combat.unknownCombatant'),actorId:token.actorId,tokenId:token.id,id:token.id}))
      :((await api.actors.state()).actors||[]).filter(actor=>actor.canEdit!==false&&(role==='gm'||actor.canOpen!==false)).map(actor=>({key:actor.id,name:actor.name,actorId:actor.id,tokenId:null,id:null}));
    const healing=info.kind==='healing',inside=scene&&all.length?await marked(scene,all,info.name):new Set(),forms=createForms({doc,t}),modal=openModal(api,doc,t(healing?'healing':'damage'),signal,t('close')),done=new Set();modal.classList.add('od2-apply');
    const amount=forms.number(t('amount'),total,()=>{for(const row of rows)row.refresh?.();},{min:0,max:9999});
    const {node,submit}=forms.form(modal,t('apply'),async()=>{
      const chosen=rows.filter(row=>row.check.value&&!done.has(row.key));if(!chosen.length)throw Object.assign(Error(),{code:'no_target'});
      for(const row of chosen){
        const value=scaled(amount.value,Number(row.factor.value)),{repeated}=await changeSheet(api,row,(data,type)=>value?healing?heal(data,value):takeDamage(data,value,type):null,`${message.id}`);
        done.add(row.key);row.note.textContent=repeated?t('apply.repeated'):`${healing?'+':'−'}${value}`;row.check.input.checked=false;
      }
      if(done.size===rows.length||rows.every(row=>!row.check.value)){modal.close();}
    },error=>api.i18n.has(`error.${error?.code}`)?t(`error.${error.code}`):t('error.apply'));
    const list=el('div','od2-targets');node.prepend(amount.node,list);
    const linked=new Map(all.map(token=>[token.id,token]));
    for(const row of rows){
      const line=el('div','od2-target-row');row.check=forms.check(row.name,sameTarget(row.name,info.target)||inside.has(row.id));row.factor=forms.select(t('factor'),FACTORS.map(([value,key])=>[value,t(key)]),1,()=>row.refresh());row.note=el('span','od2-target-note');
      row.refresh=()=>{if(!done.has(row.key))row.note.textContent=row.check.value?`${healing?'+':'−'}${scaled(amount.value,Number(row.factor.value))}`:'';};row.check.input.addEventListener('change',row.refresh);
      line.append(row.check.node,row.factor.node);
      if(info.save&&!healing){
        const pick=el('button','od2-button',info.save.toUpperCase());pick.type='button';pick.title=t(`save.${info.save}`);
        pick.onclick=async()=>{pick.disabled=true;try{const outcome=await saveRoll(row,linked.get(row.id),info.save);row.check.input.checked=true;row.factor.input.value=outcome==='success'?(info.half?'0.5':'0'):'1';row.refresh();pick.classList.toggle('od2-saved',outcome==='success');}catch{row.note.textContent=t('error.roll');}finally{pick.disabled=false;}};line.append(pick);
      }
      line.append(row.note);row.refresh();list.append(line);
    }
    if(!rows.length){list.append(el('p','od2-empty',t('apply.noTargets')));submit.disabled=true;submit.dataset.locked='true';}
  }
  /** Players hand out healing, and take the damage aimed at a token of theirs. */
  async function mine(message,info){
    const tokens=(await sceneTokens(api,await sceneOf(api,{sceneId:message.sceneId})).catch(()=>[])).filter(token=>token.canControl);
    return tokens.length>0&&(info.kind==='healing'||tokens.some(token=>sameTarget(token.name,info.target)));
  }
  async function saveRoll(row,token,id){
    const view=token?await sheet(token):await api.actors.sheet(row.actorId,{}),type=view.actorType||view.type,target=(type==='monster'?derive(view.data,type).jp:saveValue(view.data,id==='jp'?'jpd':id).value)+(exhausted(view.data)?-2:0);
    const result=rollResult(await api.dice.roll('1d20',{label:rollLabel(type==='monster'?'JP':id.toUpperCase(),row.name,{limit:target}),visibility:token?.hidden?'gm':'public'},{requestId:crypto.randomUUID()}));return testOutcome(result.natural,target);
  }
  /** Players read the outcome of a test. Only the game master reads an attack against a hidden armour class. */
  async function attackLine(node,message,info,result){
    const plain=result.natural===20?'critical':result.natural===1?'fumble':null;let kind=plain,armor=null;
    if(!plain&&role==='gm'&&info.target){
      const token=(await sceneTokens(api,await sceneOf(api,{sceneId:message.sceneId}))).find(row=>sameTarget(row.name,info.target));
      if(token){const view=await sheet(token),shown=derive(view.data,view.actorType||view.type);armor=typeof shown.ac==='number'?shown.ac:shown.armor.value;kind=attackOutcome(result.total,result.natural,armor);}
    }
    if(kind)node.append(outcome(kind,armor===null?'':`${t('armorShort')} ${armor}`));
  }
  const outcome=(kind,extra='')=>el('strong',`od2-chat-outcome${['failure','miss','fumble'].includes(kind)?' od2-bad-outcome':''}`,[t(`outcome.${kind}`),extra].filter(Boolean).join(' · '));
  async function read(message){
    if(!message?.id||!message.roll||message.deleted||seen.has(String(message.id))||!doc)return;
    const info=parseLabel(message.text,words);if(!info.kind&&info.limit===null)return;
    let result;try{result=rollResult(message);}catch{return;}seen.add(String(message.id));
    const node=el('div','od2-chat-actions'),expression=String(message.roll.expression||'').replace(/\s/g,'');
    if(info.kind==='attack')await attackLine(node,message,info,result).catch(()=>{});
    else if(info.kind==='damage'||info.kind==='healing'){
      if(role!=='gm'&&!await mine(message,info))return;
      const button=el('button','od2-button',t('apply'));button.type='button';button.onclick=async()=>{button.disabled=true;try{await apply(message,info,numeric(result.total));}finally{button.disabled=false;}};node.append(button);
    }else if(info.kind==='reaction')node.append(outcome(`reaction.${reactionBand(whole(result.total))}`));
    else if(info.limit!==null)node.append(outcome(expression==='1d20'?testOutcome(result.natural,info.limit):result.total<=info.limit?'success':'failure'));
    if(node.childElementCount)chatRolls.add(message.id,node,signal);
  }
  function mount(block){
    doc=block.root.ownerDocument;role=block.context.role;const release=api.events.on('chat.message',payload=>void read(payload?.message??payload));
    void Promise.resolve(api.chat.history()).then(rows=>{for(const row of (Array.isArray(rows)?rows:rows?.messages||[]).slice(-30))void read(row);}).catch(()=>{});
    block.signal?.addEventListener('abort',()=>release?.(),{once:true});return release;
  }
  return {mount,read};
}
