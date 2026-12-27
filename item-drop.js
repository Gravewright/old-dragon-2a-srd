import {compendiumItem} from './sources.js';
const ITEM='application/x-gravewright-item',COMPENDIUM='application/x-gravewright-compendium';
export const OWNED_TYPES=['weapon','ammo','armor','gear','magic','spell','effect'],BUILD_TYPES=['race','class','specialization'];
export const listOf=type=>type==='spell'?'spells':type==='effect'?'effects':'items';
export const acceptsItemDrop=transfer=>!!transfer&&(transfer.types.includes(ITEM)||transfer.types.includes(COMPENDIUM));
/** The payload has to be read while the browser still offers it; the document comes from an authorized read. */
export function dropReference(transfer,context){
  const text=transfer.getData(ITEM)||transfer.getData(COMPENDIUM);let ref;try{ref=JSON.parse(text);}catch{return null;}
  const table=ref?.tableId??ref?.campaign;if(!ref||table!==context.tableId||typeof ref.id!=='string'||ref.kind!==undefined&&ref.kind!=='item')return null;
  return typeof ref.packId==='string'?{packId:ref.packId,id:ref.id}:{id:ref.id};
}
export async function droppedItem(ref,{api,sources=null}){
  if(ref.packId)return sources?sources.read(ref):compendiumItem(await api.compendiums.read(ref),ref.id);
  const item=await api.items.get(ref.id);return item?.canOpen===false?null:item;
}
export function ownedItem(item){
  const {quantity,...data}=structuredClone(item.data||{}),count=Number(quantity);
  return {id:crypto.randomUUID(),sourceId:item.id,name:item.name,type:item.type,quantity:Number.isFinite(count)&&count>0?Math.min(count,1e6):1,equipped:false,enabled:true,data};
}
/** Only one suit of armour and one shield protect at a time. */
export function equip(items,id,value){
  const target=items.find(row=>row.id===id);if(!target)return items;const shield=target.data?.category==='shield';
  return items.map(row=>row.id===id?{...row,equipped:value}:value&&target.type==='armor'&&row.type==='armor'&&row.equipped&&(row.data?.category==='shield')===shield?{...row,equipped:false}:row);
}
