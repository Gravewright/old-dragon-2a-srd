import {numeric,object,settle,clamp} from './rules.js';
import {createActions} from './actions.js';
import {createCharacterSheet} from './character-sheet.js';
import {createMonsterSheet} from './monster-sheet.js';
import {createItemSheet,itemWindow} from './item-sheet.js';
import {createSheetRefresh} from './sheet-updates.js';
import {createForms} from './forms.js';
import {openBuilder,openLevelUp,openPicker} from './builder-ui.js';
import {BUILD_TYPES,OWNED_TYPES,acceptsItemDrop,dropReference,droppedItem,listOf,ownedItem} from './item-drop.js';

/** Common host of every sheet: the document, its save queue, its windows and what other people change meanwhile. */
export async function mountSheet({root,context,api,signal,storage,sheet:frame},system,isItem=false){
  const doc=root.ownerDocument,t=(key,params)=>api.i18n.t(key,params);root.setAttribute('translate','no');
  const scope=context.tokenId?{tokenId:context.tokenId}:{},shown=()=>({...(isItem?frame.item:frame.actor),data:frame.data,canEdit:frame.canEdit});
  let view=shown();
  /** Only the window itself can read a sheet that is presented to this member. */
  async function readActor(){
    if(!frame.canEdit){const value=shown();if(value.version>=view.version&&value.sheetVersion>=view.sheetVersion)return value;}
    return api.actors.sheet(context.actorId,scope);
  }
  const type=isItem?view.type:view.type||view.actorType||context.actorType,{el}=createForms({doc,t});
  const prepare=data=>{const next=structuredClone(object(data));return isItem?next:settle(next,type);};
  let draft=prepare(view.data),name=view.name,changes=0,saved=0,pending,timer,uploading=null,editing=0,updates,building=false,saveState='saved',conflicted=false,sheet;
  let drops=Promise.resolve(),opener=null;const work=new Set(),windows=new Set(),indicators=new Set();
  const shell=el('form','od2-sheet'),notice=el('p','od2-notice');notice.role='status';notice.hidden=true;shell.onsubmit=event=>event.preventDefault();root.replaceChildren(shell);

  // ---- saving
  let retry;
  function status(state=saveState){
    saveState=state;if(retry)retry.hidden=state!=='error'||conflicted;
    for(const node of indicators){node.dataset.state=view.canEdit?state:'readonly';const text=view.canEdit?{waiting:'save.waiting',saving:'save.saving',error:'save.failed'}[state]:'readOnly';node.textContent=text?t(text):'';}
  }
  function saveStatus(){
    for(const node of indicators)if(!node.isConnected)indicators.delete(node);
    const box=el('span','od2-save-line'),node=el('span','od2-save-status');node.setAttribute('role','status');node.setAttribute('aria-live','polite');indicators.add(node);
    retry=el('button','od2-button od2-save-retry',t('save.retry'));retry.type='button';retry.onclick=()=>void flush().catch(error);box.append(node,retry);status();return box;
  }
  const say=text=>{notice.textContent=text;notice.hidden=false;};
  const failure=cause=>cause?.code&&api.i18n.has(`error.${cause.code}`)?t(`error.${cause.code}`):t('error.action');
  const error=cause=>{if(signal.aborted)return;conflicted=cause?.code==='conflict';say(conflicted?t('conflict'):t('save.error'));status('error');};
  const problem=cause=>{if(!signal.aborted)say(failure(cause));};
  function mark(){changes++;status('waiting');clearTimeout(timer);timer=setTimeout(()=>void flush().catch(error),450);}
  async function drain(){
    if(saved!==changes)status('saving');
    while(saved!==changes&&!signal.aborted){
      const revision=changes,data=structuredClone(draft),nextName=String(name||'').trim()||view.name;
      if(isItem){const result=await api.items.update({id:view.id,version:view.version,name:nextName,data});view={...view,version:result?.item?.version??result?.version??view.version+1,data,name:nextName};}
      else{const result=await api.actors.saveSheet({actorId:context.actorId,tokenId:context.tokenId||null,name:nextName,version:view.version,sheetVersion:view.sheetVersion,data});view={...view,...result,data,name:nextName};}
      saved=revision;
    }
    conflicted=false;status('saved');
  }
  function flush(){clearTimeout(timer);pending??=drain().finally(()=>{pending=undefined;void updates?.resume();});return pending;}
  async function flushAll(){for(;;){const current=drops;await Promise.all([current,uploading,...work]);await flush();if(signal.aborted||current===drops&&!uploading&&!work.size)return;}}
  frame.beforeClose(()=>flushAll().catch(cause=>{error(cause);throw cause;}));
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  const mutate=change=>{if(!view.canEdit||building)return;change(draft);draft=prepare(draft);mark();render();};
  /** Typing in a field keeps the field: the sheet is not drawn again. */
  const quiet=change=>{if(!view.canEdit||building)return;change(draft);mark();};
  /** Rolls that change the sheet write it before they go on. */
  const commit=async change=>{if(!view.canEdit)throw Object.assign(Error(),{code:'permission_denied'});mutate(change);await flush();};

  // ---- windows and actions
  const hold=()=>{editing++;let held=true;return ()=>{if(held){held=false;editing--;void updates?.resume();}};};
  /** A window closes once what it started is saved; a failed save keeps it open. */
  const finished=()=>!work.size&&!pending&&changes===saved||Promise.all([...work]).then(flush).then(()=>true,cause=>{error(cause);return false;});
  function modal(title,{width}={}){
    const from=opener||doc.activeElement,key=from?.dataset?.od2Key,release=hold(),window=system.openModal(title,{signal,opener:from,width,canClose:finished});windows.add(window);
    window.addEventListener('close',()=>{windows.delete(window);release();queueMicrotask(()=>{if(!signal.aborted&&!from?.isConnected&&key)shell.querySelector(`[data-od2-key="${CSS.escape(key)}"]`)?.focus();});},{once:true});return window;
  }
  /** One action at a time per control; its writes stay in the save queue. */
  async function act(node,event,run){
    const disabled=node?.disabled;if(node)node.disabled=true;const before=opener;notice.hidden=notice.hidden||!conflicted;
    try{opener=node||doc.activeElement;const result=run(event);opener=before;if(result?.then){work.add(result);try{await result;}finally{work.delete(result);}}}
    catch(cause){opener=before;problem(cause);}finally{if(node?.isConnected)node.disabled=!!disabled;}
  }

  // ---- image and token
  const focus=()=>['x','y'].map((axis,index)=>clamp(numeric(object(draft.portraitFocus)[axis],index?0:50),0,100));
  const portraitPosition=()=>focus().map(value=>`${value}%`).join(' ');
  function openToken(){
    const window=modal(t('token.options')),body=el('div','od2-modal-body'),forms=createForms({doc,t}),token=()=>object(draft.token),row=el('div','od2-form-grid');window.append(body);
    for(const [key,label] of [['name','token.showName'],['bar_1','token.showBar']])row.append(forms.check(t(label),object(token().display)[key]!==false,value=>mutate(data=>{data.token={...token(),display:{...object(token().display),[key]:value}};})).node);
    const size=forms.number(t('token.size'),numeric(token().size,1),value=>{if(value)mutate(data=>{data.token={...token(),size:value};});},{min:1,max:100});size.input.disabled=context.role!=='gm';row.append(size.node);body.append(row);
    const framing=el('div','od2-portrait-framing');
    for(const kind of ['portrait','token']){
      const input=el('input');input.type='file';input.accept='image/png,image/jpeg,image/webp';body.append(forms.wrap(t(kind==='portrait'?'token.uploadPortrait':'token.uploadToken'),input));
      input.onchange=()=>{const file=input.files?.[0];if(!file||uploading)return;if(file.size>1e7){say(t('error.file_too_large'));return;}
        input.disabled=true;uploading=(async()=>{await flush();await api.actors.uploadImage({id:context.actorId,kind,file});view=await readActor();if(!signal.aborted){draft=prepare(view.data);name=view.name;render();frame();}})().catch(problem).finally(()=>{uploading=null;input.disabled=false;input.value='';void updates?.resume();});};
    }
    function frame(){
      framing.replaceChildren();const url=view.portraitUrl||view.tokenUrl;if(!url)return;const picture=el('div','od2-portrait-preview'),image=el('img','od2-portrait-preview-image');image.src=url;image.alt='';image.style.objectPosition=portraitPosition();picture.append(image);
      const shown=shell.querySelector('.od2-portrait')?.getBoundingClientRect();picture.style.aspectRatio=shown?.width&&shown.height?String(shown.width/shown.height):'8 / 3';framing.append(picture);
      for(const [index,axis] of ['x','y'].entries()){const input=el('input'),label=el('label','od2-focus-control',t(`token.focus.${axis}`)),out=el('output','',`${focus()[index]}%`);input.type='range';input.min='0';input.max='100';input.value=String(focus()[index]);input.setAttribute('aria-label',t(`token.focus.${axis}`));
        input.oninput=()=>{const value=Number(input.value);mutate(data=>{data.portraitFocus={...object(data.portraitFocus),[axis]:value};});image.style.objectPosition=portraitPosition();out.textContent=`${value}%`;};label.append(input,out);framing.append(label);}
    }
    body.append(framing);frame();
  }

  // ---- documents this sheet owns
  const add=item=>{
    if(BUILD_TYPES.includes(item.type)&&type==='character'){mutate(data=>{data.build={...object(data.build),[item.type]:{id:item.id,name:item.name,type:item.type,data:structuredClone(item.data)}};});return null;}
    if(!OWNED_TYPES.includes(item.type)||type==='monster'&&item.type!=='effect')throw Object.assign(Error(),{code:'unsupported_item'});
    const entry=ownedItem(item);mutate(data=>{const key=listOf(item.type),same=key==='items'&&['ammo','gear'].includes(item.type)&&(data.items||[]).find(row=>row.sourceId===item.id);if(same)same.quantity=numeric(same.quantity,1)+entry.quantity;else data[key]=[...(data[key]||[]),entry];});return entry;
  };
  const editOwned=(list,id)=>itemWindow({doc,t,api,modal,canEdit:view.canEdit,read:()=>(draft[list]||[]).find(row=>row.id===id),write:change=>mutate(data=>{const row=(data[list]||[]).find(entry=>entry.id===id);if(row)change(row);}),flush});
  const pick=types=>openPicker({doc,t,modal,sources:system.sources,types,add:async item=>{add(item);},failure});
  const create=(kind,label)=>{const entry=add({id:'',name:label,type:kind,data:{}});return editOwned(listOf(kind),entry.id);};
  async function build(mode){
    if(building||!view.canEdit)return;await flush();const before=JSON.stringify(draft);
    const store=async next=>{if(JSON.stringify(draft)!==before)throw Object.assign(Error(),{code:'conflict'});draft=prepare(next);mark();await flush();render();};
    await(mode==='create'?openBuilder:openLevelUp)({doc,t,api,modal,sources:system.sources,draft:structuredClone(draft),commit:store,failure});
  }

  const actions=isItem?null:createActions({doc,t,api,context,areas:system.areas,data:()=>draft,name:()=>name,type,modal,commit,flush,sources:system.sources});
  const env={doc,t,api,context,root:shell,signal,storage,type,actions,system,draft:()=>draft,view:()=>view,name:()=>name,rename:value=>{name=value;mark();},mutate,quiet,commit,act,hold,render:()=>render(),openModal:modal,portraitPosition,saveStatus,openToken,editOwned,pick,create,build,flush,failure,say,sources:system.sources};
  sheet=(isItem?createItemSheet:type==='monster'?createMonsterSheet:createCharacterSheet)(env);await sheet.ready;if(signal.aborted)return;
  function render(){if(!signal.aborted)sheet.render(notice);status();}

  if(!isItem){
    const surface=frame.root||root,accepts=event=>view.canEdit&&!building&&acceptsItemDrop(event.dataTransfer);
    surface.addEventListener('dragover',event=>{if(accepts(event)){event.preventDefault();event.dataTransfer.dropEffect='copy';}},{signal});
    surface.addEventListener('drop',event=>{
      if(!accepts(event))return;event.preventDefault();event.stopPropagation();const ref=dropReference(event.dataTransfer);
      drops=drops.then(async()=>{
        const item=ref&&await droppedItem(ref,{api,sources:type==='character'?system.sources:null});if(signal.aborted)return;if(!item)throw Object.assign(Error(),{code:'unsupported_item'});
        const entry=add(item);if(entry)sheet.reveal?.(listOf(item.type),entry.id);
      }).catch(problem);
    },{signal});
    updates=createSheetRefresh({context,signal,current:()=>view,busy:()=>pending||uploading||editing||building||changes!==saved,read:readActor,error,
      apply:current=>{if(current.sheetVersion!==view.sheetVersion||current.version!==view.version||current.canEdit!==view.canEdit){view=current;draft=prepare(view.data);name=view.name;render();}}});
    const release=system.actorUpdates.subscribe(updates.invalidate),watch=frame.onChange(()=>{if(!frame.canEdit||!view.canEdit)updates.invalidate();});signal.addEventListener('abort',()=>{release();watch?.remove();},{once:true});
  }
  render();
  const languages=api.i18n.onChange(()=>render());signal.addEventListener('abort',languages,{once:true});
}
