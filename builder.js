import {ABILITIES,SAVES,RuleError,armorStopsSpells,buildOf,castingOf,chancesOf,clamp,hitDie,hitPoints,levelOf,list,maxLevel,numeric,object,settle,spellCircles,talentPoints,whole,xpAfterLevel} from './rules.js';
import {ownedItem} from './item-drop.js';

/** How the table rolls attributes. `order` keeps the results where they fell; the others are placed by the player. */
export const METHODS={
  classic:{expression:'3d6',order:true},adventurer:{expression:'3d6'},heroic:{expression:'4d6kh3'},double:{expression:'max(3d6, 3d6)',order:true},commoner:{expression:'1d6 + 7'},
  distribution:{expression:'1d6',count:7,base:8},racial:{expression:'3d6',count:4,racial:true},manual:{},
};
/** Strong and weak attribute of each race in the racial style. Humans and half-elves choose theirs. */
export const RACIAL={elfo:['dex','con'],anao:['con','cha'],halfling:['dex','str'],gnomo:['int','wis']};
/** Dice of the distribution style: nothing above 18, and no die in two places. */
export function distribute(dice,places){
  const scores=Object.fromEntries(ABILITIES.map(id=>[id,8]));dice.forEach((value,index)=>{const id=places[index];if(ABILITIES.includes(id))scores[id]+=value;});
  if(Object.values(scores).some(value=>value>18))throw new RuleError('score_limit');return scores;
}
/** Moving a result onto another attribute swaps the two, so no result is ever used twice. */
export function placeResult(order,ability,index){const next={...order},other=ABILITIES.find(id=>next[id]===index);if(other)next[other]=next[ability];next[ability]=index;return next;}

const identifier=item=>item?.data?.identifier||'';
export const specializationsOf=(items,base,race)=>items.filter(item=>identifier(base)&&item.data?.base===identifier(base)&&(!item.data?.rules?.race||item.data.rules.race===identifier(race)));
/** A character without a class yet still goes through the builder. */
export const canCreate=data=>!buildOf(data).class;
export const alignmentsOf=specialization=>{const only=list(specialization?.data?.rules?.alignment);return only.length?only:['law','neutral','chaos'];};
export const weaponIds=items=>new Set(items.filter(item=>item.type==='weapon').map(identifier).filter(Boolean));

/** What this character still has to choose, read from the rules of its race, class and specialization. */
export function choicesOf(data){
  const {race,class:base,raceRules,specialRules,keeps}=buildOf(data),level=levelOf(data),casting=castingOf(data),points=talentPoints(data);
  const mastered=list(base?.data?.abilities).some(row=>row.id==='maestria-em-arma')&&keeps('maestria-em-arma'),frozen=list(specialRules.frozen).includes('maestria-em-arma');
  const talents=chancesOf(data).filter(row=>row.kind==='talent').map(row=>row.id);
  return {race,saves:list(raceRules.saveChoice).filter(id=>id in SAVES),mastery:mastered?frozen||level<3?1:2:0,groups:mastered&&!frozen&&level>=10,
    racialWeapon:specialRules.racialWeapon||null,talents,points:talents.length?points.total:0,casting};
}
/** Weapons a racial specialist may name: by the words of the rule or by how they are used. */
export const racialWeapons=(rule,weapons)=>!rule?[]:weapons.filter(item=>rule.attack?item.data?.attack===rule.attack:list(rule.names).some(name=>identifier(item).split('-').includes(name)));

/** Spells a caster may write down, by circle. Casters without a book know the whole list of the circles they reach. */
export function spellsFor(spells,data){
  const casting=castingOf(data);if(!casting)return [];
  return spells.map(item=>({item,circle:spellCircles(item,casting).find(circle=>numeric(casting.slots[circle-1])>0||!casting.slots.length&&circle===1)})).filter(row=>row.circle&&!(casting.exclusive&&foreign(row.item,casting)));
}
const foreign=(item,casting)=>!list(object(item.data?.lists)[casting.list]).length&&!list(object(item.data?.lists)[casting.exclusive]).length;
/** Clerics pray for any spell of their list and warlocks need no book; only mages choose what is written. */
export const knowsWholeList=casting=>!!casting&&(casting.list==='divina'||casting.book===false);
export function learnedSpells(data,spells){
  const casting=castingOf(data),known=new Set(list(data.spells).map(row=>row.sourceId||row.id)),names=new Set(list(data.spells).map(row=>row.name));if(!casting)return [];
  const rows=spellsFor(spells,data).filter(({item})=>!known.has(item.id)&&!names.has(item.name));
  return rows.filter(({item})=>knowsWholeList(casting)||casting.exclusive&&list(object(item.data?.lists)[casting.exclusive]).length&&exclusiveReached(data,item,casting)).map(row=>row.item);
}
/** Illusionists and necromancers write their own spells at levels 1, 3, 6 and 10. */
const STEPS={1:1,2:3,3:6,5:10};
const exclusiveReached=(data,item,casting)=>levelOf(data)>=numeric(STEPS[list(object(item.data.lists)[casting.exclusive])[0]],99);

/** Prices are written in copper; the purse is spent from gold down and the change comes back in the larger coins. */
export const purse=currency=>whole(currency?.po)*100+whole(currency?.pp)*10+whole(currency?.pc);
export function pay(currency,cost){
  const left=purse(currency)-whole(cost);if(left<0)throw new RuleError('money');
  return {po:Math.floor(left/100),pp:Math.floor(left%100/10),pc:left%10};
}
/** Writes the choices of the builder on a sheet and keeps everything else it already had. */
export function createCharacter(draft,plan){
  if(!plan.race||!plan.class)throw new RuleError('builder_incomplete');
  const data=structuredClone(draft);
  Object.assign(data,{abilities:{...data.abilities,...plan.abilities},build:{race:plan.race,class:plan.class,specialization:plan.specialization||null},level:1,xp:0,hpMode:'rolled',alignment:plan.alignment||'neutral',
    saveChoice:plan.saveChoice||'',mastery:list(plan.mastery),masteryGroups:[],racialWeapon:plan.racialWeapon||'',talents:{...plan.talents},memorized:[],used:{},conditions:list(data.conditions),dying:{active:false,rounds:0,dead:false}});
  data.hpRolls=[hitDie(data).first];
  const {total,spent}=talentPoints(data);if(spent>total||Object.values(data.talents).some(value=>value<2||value>5))throw new RuleError('talent_points');
  const paid=list(plan.items).reduce((sum,row)=>sum+numeric(row.data?.cost)*bundles(row),0);
  data.currency=pay(plan.currency||{po:0},paid);
  data.items=[...list(data.items),...list(plan.items).map(row=>({...ownedItem(row),quantity:numeric(row.quantity,1)}))];
  const armed=new Set();data.items=data.items.map(row=>['weapon','armor'].includes(row.type)&&!armed.has(slot(row))?(armed.add(slot(row)),{...row,equipped:true}):row);
  // Armour that would stop the spells of this class stays in the pack.
  if(armorStopsSpells(data))data.items=data.items.map(row=>row.type==='armor'?{...row,equipped:false}:row);
  data.spells=[...list(data.spells),...list(plan.spells).map(ownedItem)];
  data.bars={...data.bars,bar_1:{}};return settle(data);
}
const slot=row=>row.type==='weapon'?'weapon':row.data?.category==='shield'?'shield':'armor';
/** Ammunition is sold by the bundle printed in the table. */
export const bundles=row=>row.type==='ammo'&&numeric(row.data?.bundle)?Math.ceil(numeric(row.quantity,1)/row.data.bundle):Math.max(1,numeric(row.quantity,1));

export function levelUp(draft,{roll,talents,mastery,masteryGroups,spells}={}){
  const level=levelOf(draft);if(level>=maxLevel(draft))throw new RuleError('level_limit');
  const data=structuredClone(draft);data.xp=xpAfterLevel(data,level+1);data.level=level+1;
  const die=hitDie(data),gained=die.average??clamp(whole(roll),1,die.faces);if(die.average===null&&!whole(roll))throw new RuleError('hit_die');
  data.hpRolls=[...Array.from({length:level},(_,index)=>numeric(list(data.hpRolls)[index],index?1:die.first)),gained];
  if(talents){data.talents={...talents};const points=talentPoints(data);if(points.spent>points.total||Object.values(talents).some(value=>value<2||value>5))throw new RuleError('talent_points');}
  if(mastery)data.mastery=list(mastery);if(masteryGroups)data.masteryGroups=list(masteryGroups);
  if(list(spells).length)data.spells=[...list(data.spells),...spells.map(ownedItem)];
  const before=hitPoints(draft);settle(data);const grew=hitPoints(data).max-before.max;
  if(before.value>0)data.bars.bar_1.value=clamp(before.value+Math.max(0,grew),0,hitPoints(data).max);return data;
}
/** Abilities and improvements that start exactly at this level. */
export function newAbilities(data,level){
  const next=structuredClone(data);next.level=level;const {race,class:base,specialization,specialRules,keeps}=buildOf(next),rows=[];
  for(const [item,origin] of [[base,'class'],[specialization,'specialization'],[race,'race']])for(const ability of list(item?.data?.abilities)){
    if(origin==='class'&&(specialization&&!keeps(ability.id)||list(specialRules.drops).includes(ability.id)))continue;
    if(numeric(ability.level,1)===level)rows.push({name:ability.name,text:ability.text});
    else if(!list(specialRules.frozen).includes(ability.id))for(const row of list(ability.improves))if(numeric(row.level)===level)rows.push({name:ability.name,text:row.text});
  }
  return rows;
}
