import {readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync(new URL(`../../compendiums/${name}.json`,import.meta.url))).packs.flatMap(pack=>pack.entries);
export const people=read('personagem'),gear=read('equipamento'),spells=read('magias'),monsters=read('monstros');
export const find=(rows,name,type)=>{const row=rows.find(entry=>entry.name===name&&(!type||entry.type===type));if(!row)throw Error(`${name} is not in the SRD data`);return structuredClone(row);};
export const own=(name,type,extra={})=>({...find(gear,name,type),equipped:true,quantity:1,...extra});
export function hero({race='Humano',base='Guerreiro',special=null,level=1,scores={},...extra}={}){
  return {level,xp:0,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10,...scores},build:{race:race&&find(people,race,'race'),class:base&&find(people,base,'class'),specialization:special&&find(people,special,'specialization')},items:[],spells:[],effects:[],...extra};
}
