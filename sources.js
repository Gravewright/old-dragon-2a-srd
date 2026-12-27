/** Which books the character sheet may read: the SRD of this package, content modules and the table's own compendiums. */
export const SYSTEM_ID='gravewright.old-dragon-2';
/** Identifiers the host derives for the collections of this package. A name alone never proves where a pack came from. */
export const SRD_PACKS=Object.freeze({
  'native:bd286ae2-0bb0-5493-9887-100d3bba8b1e':'od2-races',
  'native:42fe9c23-6b1a-50aa-aec2-665f8feb16f7':'od2-classes',
  'native:f7e41c4f-f521-5f48-a206-5f450a83a41d':'od2-specializations',
  'native:6261fade-3a09-5d2d-a044-72b5b227137d':'od2-weapons',
  'native:cd583667-f653-55ec-8fa7-97863cfc1759':'od2-armors',
  'native:80b4a74a-ad00-5f7f-8108-8ace39b03f62':'od2-gear',
  'native:d02f9f03-be24-5446-9392-4e59707f270f':'od2-magic',
  'native:3db4137d-b0ac-5dc6-b7a5-7a3eb86c2e45':'od2-spells',
  'native:a79dfd0e-a770-571c-bad5-f83eddafbdea':'od2-monsters',
  'native:fc23b486-a4c1-5665-8f5f-c8696adb88b6':'od2-people',
});
const fail=code=>{throw Object.assign(new Error(code),{code});};
const rows=value=>Array.isArray(value)?value:[];
const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};

/** Packs of this package return documents directly; packs of the table wrap a snapshot. The entry keeps its own identifier. */
export function compendiumItem(raw,fallbackId){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.kind!==undefined&&raw.kind!=='item')return null;
  const document=raw.type?raw:raw.data;
  if(!document||typeof document.type!=='string'||typeof document.name!=='string'||!document.name.trim()||!document.data||typeof document.data!=='object'||Array.isArray(document.data))return null;
  const id=typeof raw.id==='string'&&raw.id?raw.id:fallbackId;
  return typeof id==='string'&&id?{...structuredClone(document),id}:null;
}
/** One module that spreads its packs over several collections shares a root folder, so it stays one source. */
export function sourceOf(pack){
  if(Object.hasOwn(SRD_PACKS,pack.id))return {key:'srd',kind:'srd',name:''};
  if(!pack.locked)return {key:'table',kind:'table',name:''};
  const name=pack.folder?.[0]||String(pack.name).split(' / ')[0];return {key:`module:${name}`,kind:'module',name};
}
export function sourceGroups(packs){
  const groups=new Map([['srd',{key:'srd',kind:'srd',name:'',packs:[]}]]);
  for(const pack of packs){
    const source=sourceOf(pack);if(!groups.has(source.key))groups.set(source.key,{...source,packs:[]});
    groups.get(source.key).packs.push({id:pack.id,label:pack.label||String(pack.name).split(' / ').slice(1).join(' / ')||pack.name});
  }
  const rank={srd:0,module:1,table:2};
  return [...groups.values()].filter(group=>group.packs.length).sort((a,b)=>rank[a.kind]-rank[b.kind]||a.name.localeCompare(b.name));
}
export const sourceName=(source,t)=>source.kind==='srd'?t('source.srd'):source.kind==='table'?t('source.table'):source.name;

export function sourceState(state,rules){
  const packs=rows(state?.packs).filter(pack=>pack.systemId===SYSTEM_ID&&rows(pack.entries).some(entry=>entry.kind==='item'));
  const saved=object(rules).characterSources,configured=saved!==undefined;
  // A selection somebody emptied or damaged reads nothing; only a table that never chose starts with the SRD.
  const selected=new Set(configured?saved?.version===1?rows(saved.packIds).filter(id=>typeof id==='string'):[]:packs.filter(pack=>Object.hasOwn(SRD_PACKS,pack.id)).map(pack=>pack.id));
  return {packs,configured,selectedIds:[...selected],active:packs.filter(pack=>selected.has(pack.id))};
}
export const mergeSources=(current,packIds)=>({...structuredClone(object(current?.value)),characterSources:{version:1,packIds:[...new Set(packIds)]}});

export function createSources({api,storage,signal}){
  let current=null,state={packs:[]},snapshot=sourceState(state,null),signature='',generation=0,pending,queue=Promise.resolve();
  const documents=new Map(),check=()=>{if(signal?.aborted)fail('cancelled');};
  function rebuild(){
    snapshot=sourceState(state,current?.value);
    const next=JSON.stringify(snapshot.active.map(pack=>[pack.id,pack.version,pack.entries.map(entry=>[entry.id,entry.version])]));
    if(next!==signature){signature=next;generation++;documents.clear();}
    return snapshot;
  }
  async function refresh(){
    check();pending??=Promise.all([api.compendiums.state(),storage.table.get('rules')]).then(([next,rules])=>{state=next;current=rules;return rebuild();}).finally(()=>{pending=undefined;});
    await pending;check();return snapshot;
  }
  const index=types=>snapshot.active.flatMap(pack=>pack.entries.filter(entry=>entry.kind==='item'&&(!types||types.includes(entry.type))).map(entry=>({...entry,packId:pack.id,source:sourceOf(pack)})));
  /** Whole documents of these types, from every book this table selected. */
  function load(types){
    const task=queue.then(async()=>{
      await refresh();const wanted=index(types),revision=generation,jobs=new Map();
      for(const entry of wanted)if(!documents.has(`${entry.packId}/${entry.id}`)){if(!jobs.has(entry.packId))jobs.set(entry.packId,[]);jobs.get(entry.packId).push(entry.id);}
      for(const [packId,ids] of jobs)for(let start=0;start<ids.length;start+=100){
        const batch=ids.slice(start,start+100),result=await api.compendiums.read({packId,ids:batch});check();
        if(revision!==generation)fail('source_changed');
        for(const raw of rows(result?.entries)){const item=compendiumItem(raw);if(item&&batch.includes(item.id))documents.set(`${packId}/${item.id}`,item);}
      }
      return wanted.map(entry=>{const item=documents.get(`${entry.packId}/${entry.id}`);return item&&{...structuredClone(item),source:entry.source};}).filter(Boolean);
    });
    queue=task.catch(()=>{});return task;
  }
  async function read({packId,id}){
    await refresh();if(!snapshot.active.some(pack=>pack.id===packId&&pack.entries.some(entry=>entry.id===id&&entry.kind==='item')))fail('source_unavailable');
    const item=compendiumItem(await api.compendiums.read({packId,id}),id);if(!item)fail('source_unavailable');return item;
  }
  async function save(packIds){
    current=await storage.table.set('rules',mergeSources(current,packIds),{expectedRevision:current?.revision??null});rebuild();return snapshot;
  }
  return {refresh,load,read,save,index,update(next){state=next;rebuild();},get snapshot(){return snapshot;},get generation(){return generation;},get rules(){return current;}};
}

export function renderSources({doc,t,snapshot,canEdit,onChange}){
  const make=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  const section=make('section','od2-character-sources'),list=make('div','od2-character-sources-list'),notice=make('p','od2-notice'),selected=new Set(snapshot.selectedIds);
  notice.setAttribute('role','status');section.append(make('h3','',t('source.title')),list,notice);
  const groups=sourceGroups(snapshot.packs);
  const update=()=>{notice.textContent=groups.some(group=>group.packs.some(pack=>selected.has(pack.id)))?'':t('source.none');};
  const check=(text,change)=>{const label=make('label','od2-checkbox'),input=make('input');input.type='checkbox';input.disabled=!canEdit;input.onchange=()=>{change(input.checked);update();onChange([...selected]);};label.append(input,make('span','',text));return {label,input};};
  const pick=(id,value)=>{if(value)selected.add(id);else selected.delete(id);};
  for(const group of groups){
    const name=sourceName(group,t),box=make('div','od2-character-source'),head=make('div','od2-character-source-head'),own=[];box.dataset.od2Source=group.key;
    const all=check(name,value=>{for(const pack of group.packs)pick(pack.id,value);for(const row of own)row.input.checked=value;all.input.indeterminate=false;});
    const sync=()=>{const count=group.packs.filter(pack=>selected.has(pack.id)).length;all.input.checked=count===group.packs.length;all.input.indeterminate=count>0&&count<group.packs.length;};
    head.append(all.label);box.append(head);
    if(group.packs.length>1){
      const packs=make('div','od2-character-source-packs'),open=make('button','od2-character-source-open');packs.hidden=true;open.type='button';open.setAttribute('aria-expanded','false');open.setAttribute('aria-label',t('source.packs',{name}));
      open.onclick=()=>{packs.hidden=!packs.hidden;open.setAttribute('aria-expanded',String(!packs.hidden));};
      for(const pack of group.packs){const row=check(pack.label,value=>{pick(pack.id,value);sync();});row.input.checked=selected.has(pack.id);row.input.dataset.od2Pack=pack.id;own.push(row);packs.append(row.label);}
      head.append(open);box.append(packs);
    }else all.input.dataset.od2Pack=group.packs[0].id;
    sync();list.append(box);
  }
  if(!groups.length)list.append(make('p','od2-empty',t('source.empty')));
  update();return section;
}
