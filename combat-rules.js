import {activeEffects,advanceEffects,initiativeFormula,monsterInitiative,whole} from './rules.js';

/** Characters roll before or after the monsters; the monsters share one fixed place that only the game master reads. */
export const prepareInitiative=(data,type)=>type==='monster'?{expression:String(monsterInitiative(data)),secret:true}:{expression:initiativeFormula(data),secret:false};
/** Rounds are counted when the turn of whoever carries the effect ends. */
const counts=event=>event.isCurrent&&event.phase==='end';
export const hasCombatEffects=(data,events)=>events.some(counts)&&activeEffects(data).some(row=>whole(row.data?.rounds)>0);
export function advanceCombatEffects(data,event){
  if(!counts(event))return {data,changed:false};
  const next=structuredClone(data);return {changed:advanceEffects(next),data:next};
}
