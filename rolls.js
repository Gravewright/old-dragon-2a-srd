/** Read what the host rolled and what a roll was for. The label carries only words the table already sees. */
const LIMIT=48;

export function rollResult(message){
  const result=message?.roll?.result??message?.result??message,total=Number(result?.value?.value);
  if(!Number.isFinite(total))throw Error('Invalid roll result');
  const pool=result.rolls?.find(roll=>roll.plan?.initial?.sides===20),kept=pool?.facts?.filter(fact=>pool.selection?.[fact.id]==='active')||[];
  return {result,total,natural:kept.length===1?kept[0].face:undefined};
}
const cut=(text,size)=>text.length<=size?text:size>1?`${text.slice(0,size-1).trimEnd()}…`:'';
/** "Damage · Longsword · JPD ½ → Goblin". A name that does not fit is shortened, never the word, the save or the target. */
export function rollLabel(word,name='',{save='',half=false,target='',limit=null}={}){
  const tail=`${save?` · ${save.toUpperCase()}${half?' ½':''}`:''}${limit===null?'':` ≤ ${limit}`}`,room=LIMIT-word.length-tail.length;
  const goal=target?cut(` → ${target}`,Math.max(12,Math.min(26,room-6))):'',body=name?cut(` · ${name}`,room-goal.length):'';
  return `${word}${body}${tail}${goal}`.slice(0,LIMIT);
}
/** `words` maps a kind of roll to the word each language uses for it. */
export function parseLabel(text,words){
  const [head,...arrow]=String(text||'').split(' → '),target=arrow.join(' → '),pieces=head.split(' · '),limit=/^(.*?) ≤ (−?-?\d+)$/.exec(pieces.at(-1));
  if(limit)pieces[pieces.length-1]=limit[1];
  const first=pieces[0].trim(),kind=Object.keys(words).find(key=>words[key].has(first))||null,saveAt=pieces.findIndex((piece,index)=>index&&/^JP[DCS]?( ½)?$/.test(piece));
  const save=saveAt>0?pieces[saveAt]:'';if(saveAt>0)pieces.splice(saveAt,1);
  return {kind,name:pieces.slice(1).join(' · '),save:save.slice(0,3).toLowerCase().trim(),half:save.endsWith('½'),target,limit:limit?Number(limit[2].replace('−','-')):null};
}
export function labelWords(locales){
  const words={};
  for(const [kind,key] of [['attack','attack'],['damage','damage'],['healing','healing'],['reaction','reaction']])words[kind]=new Set(Object.values(locales).map(messages=>messages[key]).filter(Boolean));
  return words;
}
/** Names shortened in a label still find their token. */
export const sameTarget=(name,label)=>!!label&&(name===label||label.endsWith('…')&&String(name).startsWith(label.slice(0,-1)));
