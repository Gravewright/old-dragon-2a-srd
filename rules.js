/** Old Dragon 2 numbers. Pure functions: they read a sheet and return values, or change the draft they receive. */
export const ABILITIES=['str','dex','con','int','wis','cha'];
export const SAVES={jpd:'dex',jpc:'con',jps:'wis'};
export const EASE=[-5,-2,0,2,5];
export const COINS={po:100,pp:10,pc:1};
export const CONDITIONS=['agonizing','blinded','charmed','confused','deafened','entangled','exhausted','frightened','invisible','knockedOut','paralyzed','petrified','poisoned','prone','restrained','sleeping','surprised'];
export const WEAPON_GROUPS=['slashing','piercing','bludgeoning','shot','polearm','thrown'];

export class RuleError extends Error{constructor(code){super(code);this.code=code;}}
export const numeric=(value,fallback=0)=>{if(value===null||value===''||typeof value==='boolean')return fallback;const number=Number(value);return Number.isFinite(number)?number:fallback;};
export const whole=(value,fallback=0)=>Math.trunc(numeric(value,fallback));
export const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
export const signed=value=>{const number=numeric(value);return number<0?`−${Math.abs(number)}`:`+${number}`;};
export const list=value=>Array.isArray(value)?value:[];
export const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};

/** 2-3 gives −3, 19-20 gives +4. */
export function modifier(score){
  const value=whole(score,10);
  return value<=3?-3:value<=5?-2:value<=8?-1:value<=12?0:value<=14?1:value<=16?2:value<=18?3:4;
}
/** The last value of a {level:value} table that this level reaches. */
export function byLevel(table,level,fallback=null){
  let found=fallback;
  for(const key of Object.keys(object(table)).map(Number).sort((a,b)=>a-b))if(level>=key)found=table[key];
  return found;
}
const EXTRA_SPELLS=[[13,[1]],[15,[1,1]],[17,[2,1,1]],[19,[2,2,1]]];
export function extraSpells(score){let row=[];for(const [from,slots] of EXTRA_SPELLS)if(whole(score)>=from)row=slots;return row;}

// ---- what the character is made of
const rulesOf=item=>object(item?.data?.rules);
export function buildOf(data){
  const build=object(data.build),race=build.race||null,base=build.class||null,special=build.specialization||null,own=rulesOf(base),extra=rulesOf(special),had=special?list(extra.keeps):null;
  return {race,class:base,specialization:special,raceRules:rulesOf(race),classRules:own,specialRules:extra,keeps:id=>!special||had===null||had.includes(id)};
}
export const className=data=>{const {class:base,specialization}=buildOf(data);return (specialization||base)?.name||'';};
const levelRow=(item,level)=>{const rows=list(item?.data?.levels);return rows.length?rows[clamp(level,1,rows.length)-1]:null;};
export const maxLevel=data=>Math.max(1,list(buildOf(data).class?.data?.levels).length||10);
/** Experience this class asks for a level; specialists use their own column. */
export function xpFor(data,level){
  const {class:base,specialization}=buildOf(data),row=list(base?.data?.levels)[level-1];
  return row?numeric(specialization?row.specialXp:row.xp):null;
}
/** Race bonus first, then the rule that a session never raises more than one level. */
export function gainXp(data,amount){
  const {raceRules}=buildOf(data),bonus=whole(numeric(amount)*numeric(raceRules.xp)/100),total=Math.max(0,numeric(data.xp)+whole(amount)+bonus);
  data.xp=total;return {gained:whole(amount)+bonus,bonus};
}
/** What is left after a level: at most halfway to the next one. */
export function xpAfterLevel(data,level){
  const from=xpFor(data,level),next=xpFor(data,level+1),have=numeric(data.xp);
  return next===null||have<next?have:from+Math.floor((next-from)/2);
}
export const canLevelUp=data=>{const level=levelOf(data),next=xpFor(data,level+1);return next!==null&&numeric(data.xp)>=next;};
export const levelOf=data=>Math.max(1,whole(data.level,1));

/** Class, specialization and race abilities that apply at this level. */
export function abilitiesOf(data){
  const level=levelOf(data),{race,class:base,specialization,specialRules,keeps}=buildOf(data),drops=list(specialRules.drops),rows=[];
  const add=(item,origin,only)=>{for(const ability of list(item?.data?.abilities)){
    if(numeric(ability.level,1)>level||only&&!only(ability.id))continue;
    const frozen=origin==='class'&&list(specialRules.frozen).includes(ability.id);
    rows.push({id:ability.id,name:ability.name,text:ability.text,origin,from:item.name,level:numeric(ability.level,1),
      improves:frozen?[]:list(ability.improves).filter(row=>numeric(row.level)<=level),uses:usesOf(data,ability.id)});
  }};
  add(base,'class',id=>(!specialization||keeps(id))&&!drops.includes(id));add(specialization,'specialization');add(race,'race');
  return rows;
}
export function usesOf(data,id){
  const level=levelOf(data),{classRules,specialRules}=buildOf(data),table=specialRules.uses?.[id]||classRules.uses?.[id];
  if(!table)return null;const found=byLevel(table,level,0),max=found==='level'?level:whole(found);
  return max>0?{max,value:Math.max(0,max-whole(object(data.used)[id]))}:null;
}
/** Talents and other tests on 1d6: the character succeeds on this number or less. */
export function chancesOf(data){
  const level=levelOf(data),{classRules,specialRules,raceRules,keeps}=buildOf(data),special=!!buildOf(data).specialization,rows=[];
  const talents=special?(keeps('talentos-de-ladrao')?specialRules.talents||classRules.talents:null):classRules.talents;
  for(const id of list(talents))rows.push({id,kind:'talent',value:clamp(whole(object(data.talents)[id],2)+(raceRules.talent===id?1:0),0,5)});
  const drops=list(specialRules.drops),known=new Set(rows.map(row=>row.id)),table={...(special?Object.fromEntries(Object.entries(object(classRules.chances)).filter(([id])=>keeps(id)&&!drops.includes(id))):classRules.chances),...specialRules.chances};
  for(const [id,levels] of Object.entries(table)){const value=whole(byLevel(levels,level,0));if(value)rows.push({id,kind:'chance',value});}
  if(raceRules.talent&&!known.has(raceRules.talent))rows.push({id:raceRules.talent,kind:'race',value:2});
  const texts=new Map(list(buildOf(data).class?.data?.talents).map(row=>[row.id,row]));
  return rows.map(row=>{const known=texts.get(row.id);return known?{...row,text:known.text||'',secret:!!known.secret}:row;});
}
/** 2 in 6 each at first, two free points plus the Dexterity modifier; two more at 3, 6 and 10. */
export function talentPoints(data){
  const level=levelOf(data),steps=[3,6,10].filter(step=>level>=step).length;
  return {total:Math.max(0,2+modifier(abilityScore(data,'dex')))+steps*2,spent:chancesOf(data).filter(row=>row.kind==='talent').reduce((sum,row)=>sum+whole(object(data.talents)[row.id],2)-2,0)};
}

// ---- modifiers written on equipped items and active effects
export const itemsOf=data=>list(data.items);
export const activeEffects=data=>list(data.effects).filter(row=>row?.enabled!==false);
const magicOn=data=>[...itemsOf(data).filter(item=>item.type==='magic'&&item.equipped&&!['weapon','sword'].includes(item.data?.category)),...activeEffects(data)];
function bonusRows(data,key){return magicOn(data).filter(row=>numeric(row.data?.[key])).map(row=>({name:row.name,value:whole(row.data[key])}));}
const total=rows=>rows.reduce((sum,row)=>sum+numeric(row.value),0);
export const abilityScore=(data,id)=>whole(object(data.abilities)[id],10);

// ---- armour, load and movement
export function wornArmor(data){
  const worn=itemsOf(data).filter(item=>item.type==='armor'&&item.equipped),armor=worn.filter(item=>item.data?.category!=='shield'),shields=worn.filter(item=>item.data?.category==='shield');
  const best=rows=>rows.reduce((left,right)=>!left||armorBonus(right)>armorBonus(left)?right:left,null);
  return {armor:best(armor),shield:best(shields)};
}
export const armorBonus=item=>whole(item?.data?.bonus)+whole(item?.data?.magicBonus);
const ownsEquipmentRules=data=>buildOf(data).specialRules.ownEquipment===true;
/** Some specialists learn to fight with large weapons and shields. */
const combatant=data=>{const from=numeric(buildOf(data).specialRules.warrior);return from>0&&levelOf(data)>=from;};
export function halvesArmor(data,item){const category=item?.data?.category;return !ownsEquipmentRules(data)&&!(category==='shield'&&combatant(data))&&list(buildOf(data).classRules.halfArmor).includes(category);}
export function armorClass(data){
  const {armor,shield}=wornArmor(data),rows=[{key:'base',value:10,first:true},{key:'ability.dex',value:modifier(abilityScore(data,'dex'))}];
  for(const item of [armor,shield])if(item){const full=armorBonus(item);rows.push({name:item.name,value:halvesArmor(data,item)?Math.floor(full/2):full});}
  rows.push(...bonusRows(data,'armorBonus'));
  if(whole(data.acOther))rows.push({key:'other',value:whole(data.acOther)});
  return {value:total(rows),rows};
}
export function itemLoad(item){
  const data=object(item?.data),count=item?.quantity===undefined?1:Math.max(0,numeric(item.quantity,1));
  if(['weapon','armor','magic'].includes(item?.type))return numeric(data.load)*count;
  if(item?.type==='ammo')return 0;
  if(['transport','siege','ship'].includes(data.category))return 0;
  return numeric(data.weight)*count;
}
export function carrying(data){
  const items=itemsOf(data).filter(item=>item.carried!==false),coins=object(data.currency),count=whole(coins.po)+whole(coins.pp)+whole(coins.pc);
  const bag=Math.max(0,...items.map(item=>whole(item.data?.loadBonus))),value=Math.floor(items.reduce((sum,item)=>sum+itemLoad(item),0)+1e-9)+Math.floor(count/100);
  const max=Math.max(abilityScore(data,'str'),abilityScore(data,'con'))+bag;
  return {value,max,over:value>max};
}
export const conditionsOf=data=>new Set([...list(data.conditions),...activeEffects(data).map(row=>row.data?.condition).filter(Boolean)]);
export const exhausted=data=>conditionsOf(data).has('exhausted')||carrying(data).over;
export function movement(data){
  const rows=[{name:buildOf(data).race?.name,key:'base',value:whole(data.movement??buildOf(data).race?.data?.movement,9),first:true},...bonusRows(data,'moveBonus')];
  if(carrying(data).over)rows.push({key:'overload',value:-3});
  const value=Math.max(0,total(rows));return {value,rows,run:value*2,climb:Math.floor(value/3),swim:Math.floor(value/2)};
}

// ---- attack and saves
export function attackBase(data){
  const level=levelOf(data),{class:base,specialRules}=buildOf(data),rows=[{key:'level',value:whole(levelRow(base,level)?.ba,0),first:true}],more=whole(byLevel(specialRules.attackFrom,level,0));
  if(more)rows.push({name:buildOf(data).specialization.name,value:more});
  rows.push(...bonusRows(data,'attackBonus'));if(whole(data.attackOther))rows.push({key:'other',value:whole(data.attackOther)});
  return {value:total(rows),rows};
}
export function saveValue(data,id){
  const level=levelOf(data),{class:base,race,specialization,raceRules,specialRules}=buildOf(data);
  const rows=[{key:'level',value:whole(levelRow(base,level)?.jp,5),first:true},{key:`ability.${SAVES[id]}`,value:modifier(abilityScore(data,SAVES[id]))}];
  if(numeric(raceRules.saves?.[id]))rows.push({name:race.name,value:raceRules.saves[id]});
  if(list(raceRules.saveChoice).includes(id)&&data.saveChoice===id)rows.push({name:race.name,value:1});
  if(numeric(specialRules.saves?.[id]))rows.push({name:specialization.name,value:specialRules.saves[id]});
  rows.push(...bonusRows(data,'saveBonus'));if(whole(object(data.saveOther)[id]))rows.push({key:'other',value:whole(data.saveOther[id])});
  return {value:total(rows),rows};
}

// ---- weapons
export const weaponKind=item=>item?.data?.attack||'melee';
export function weaponGroups(item){const data=object(item?.data),kind=weaponKind(item);return [...list(data.damageTypes),...(kind==='shot'||kind==='thrown'?[kind]:[]),...(data.polearm?['polearm']:[])];}
const sameWeapon=(item,id)=>!!id&&(item.data?.identifier===id||item.id===id);
/** +1 on one weapon, +2 on two from level 3, +3 on whole groups at level 10. Specialists keep the first step. */
export function masteryBonus(data,item){
  const {class:base,specialRules,keeps}=buildOf(data);if(!list(base?.data?.abilities).some(row=>row.id==='maestria-em-arma')||!keeps('maestria-em-arma'))return 0;
  const frozen=list(specialRules.frozen).includes('maestria-em-arma'),level=frozen?1:levelOf(data),chosen=list(data.mastery).slice(0,level>=3?2:1),direct=chosen.some(id=>sameWeapon(item,id));
  if(level>=10&&(direct||list(data.masteryGroups).some(group=>weaponGroups(item).includes(group))))return 3;
  return direct?level>=3?2:1:0;
}
export function sizeLimit(data,item){
  const size=item.data?.size,{classRules,raceRules}=buildOf(data);
  return {hard:!ownsEquipmentRules(data)&&!combatant(data)&&list(classRules.hardWeapons).includes(size),tooLarge:size==='large'&&raceRules.maxWeapon==='medium',twoHanded:item.data?.twoHanded===true||size==='medium'&&raceRules.mediumTwoHanded===true};
}
const isBow=item=>weaponKind(item)==='shot'&&item.data?.ammo==='flecha';
export const ammoFor=(data,item)=>itemsOf(data).filter(row=>row.type==='ammo'&&(row.data?.launcher||row.data?.ammo)===item.data?.ammo&&numeric(row.quantity,1)>0);
export function magicOf(item){return {attack:whole(item?.data?.attackBonus)+whole(item?.data?.magicBonus),damage:whole(item?.data?.damageBonus)+whole(item?.data?.magicBonus)};}
/** Everything one attack rolls. `ease` counts the printed steps that this character always has. */
export function weaponAttack(data,item,{ammo=null,ranged=false,twoHanded=false}={}){
  const kind=weaponKind(item),distance=kind==='shot'||kind==='thrown'&&ranged,ability=distance?'dex':'str',base=attackBase(data),{race,specialization,raceRules,specialRules}=buildOf(data),level=levelOf(data);
  const hit=[...base.rows.map((row,index)=>index?row:{...row,key:'ba'}),{key:`ability.${ability}`,value:modifier(abilityScore(data,ability))}],hurt=[],magic=magicOf(item),shot=magicOf(ammo);
  if(magic.attack)hit.push({name:item.name,value:magic.attack});if(shot.attack)hit.push({name:ammo.name,value:shot.attack});
  const strength=modifier(abilityScore(data,'str'));
  if(kind!=='shot')hurt.push({key:'ability.str',value:strength});
  else if(isBow(item)&&specialRules.bowStrength&&level>=specialRules.bowStrength&&strength>0)hurt.push({key:'ability.str',value:strength});
  if(magic.damage)hurt.push({name:item.name,value:magic.damage});if(shot.damage)hurt.push({name:ammo.name,value:shot.damage});
  const mastery=masteryBonus(data,item);if(mastery)hurt.push({key:'mastery',value:mastery});
  if(isBow(item)&&numeric(raceRules.bowDamage))hurt.push({name:race.name,value:raceRules.bowDamage});
  const own=specialRules.racialWeapon;
  if(own&&(sameWeapon(item,data.racialWeapon)||!data.racialWeapon&&list(own.names).length===1&&String(item.data?.identifier||'').includes(own.names[0])))hurt.push({name:specialization.name,value:whole(own.damage)});
  hurt.push(...bonusRows(data,'damageBonus'));
  const limit=sizeLimit(data,item),ease=[];
  if(limit.hard)ease.push({key:'weaponSize',value:-2});
  if(distance&&kind==='thrown'&&raceRules.thrownEasy)ease.push({name:race.name,value:level>=6&&sameWeapon(item,data.racialWeapon)&&own?.attack==='thrown'?5:2});
  if(exhausted(data))ease.push({key:'condition.exhausted',value:-2});
  return {kind,distance,ability,hit,hurt,ease,bonus:total(hit),ease_:total(ease),dice:damageDice(item,ammo,{twoHanded:twoHanded&&item.data?.versatile}),types:list((kind==='shot'?ammo:item)?.data?.damageTypes),limit};
}
const STEPS=['4','6','8','10','12'];
/** A versatile weapon held in both hands moves one step along d4, d6, d8, d10, d12. */
export function damageDice(item,ammo,{twoHanded=false}={}){
  const dice=String((weaponKind(item)==='shot'?ammo:item)?.data?.damage||'');
  return twoHanded?dice.replace(/d(4|6|8|10)(?!\d)/,(_,faces)=>`d${STEPS[STEPS.indexOf(faces)+1]}`):dice;
}
export function sneakMultiplier(data){const {classRules,specialRules}=buildOf(data),table=Object.hasOwn(specialRules,'sneak')?specialRules.sneak:classRules.sneak;return whole(byLevel(table,levelOf(data),0));}

const TERM=/^(?:(\d{0,3})d(\d{1,3})|(\d{1,4}))$/i;
/** "2d6+4" and "1d6 + 2d6" become signed terms; anything else is not dice. */
function terms(text){
  const plain=String(text??'').replace(/−/g,'-').replace(/\s+/g,'');if(!plain||plain.length>60)return null;
  const rows=(plain.startsWith('-')?plain:`+${plain}`).match(/[+-][^+-]*/g).map(part=>({sign:part[0]==='-'?-1:1,match:TERM.exec(part.slice(1))}));
  return rows.length<=6&&rows.every(row=>row.match&&(!row.match[2]||row.sign>0&&whole(row.match[1]||1)>0&&whole(row.match[2])>0))?rows.map(({sign,match})=>match[2]?{count:whole(match[1]||1),faces:whole(match[2])}:{fixed:sign*whole(match[3])}):null;
}
export const validDice=text=>terms(text)!==null;
/** The dice, or their highest face when the target cannot defend itself, apart from the fixed part. */
export function dicePart(text,maximum=false){
  const rows=terms(text);if(!rows)throw new RuleError('formula_invalid');
  const dice=rows.filter(row=>row.faces),plus=rows.reduce((sum,row)=>sum+(row.fixed||0),0);
  if(!dice.length)return {roll:String(plus),plus:0};
  if(maximum)return {roll:String(dice.reduce((sum,row)=>sum+row.count*row.faces,0)),plus};
  const roll=dice.map(row=>`${row.count}d${row.faces}`).join(' + ');return {roll:dice.length>1?`(${roll})`:roll,plus};
}
export const plusText=value=>value?` ${value<0?'-':'+'} ${Math.abs(value)}`:'';
export function attackFormula(bonus,ease=0){return `1d20${plusText(whole(bonus))}${plusText(whole(ease))}`;}
/** Dice first, then the sneak attack, then the critical hit; fixed bonuses come last. Never less than 1. */
export function damageFormula(dice,bonus=0,{critical=false,multiplier=1,maximum=false}={}){
  const {roll,plus}=dicePart(dice,maximum),times=Math.max(1,whole(multiplier,1))*(critical?2:1);
  return `max(1, ${roll}${times>1?` * ${times}`:''}${plusText(plus+whole(bonus))})`;
}
export function attackOutcome(total,natural,ac){return natural===20?'critical':natural===1?'fumble':ac===null||ac===undefined?null:total>ac?'hit':'miss';}
/** A test succeeds on the target or less. 1 always succeeds and 20 always fails. */
export function testOutcome(natural,target){return natural===1||natural!==20&&natural<=target?'success':'failure';}
export const easeOf=value=>value>0?value>=5?5:2:value<0?value<=-5?-5:-2:0;

// ---- spells
export function castingOf(data){
  const level=levelOf(data),{class:base,classRules,specialRules,keeps,specialization}=buildOf(data);
  const kept=!specialization||['magias-divinas','magias-arcanas'].some(id=>keeps(id)),own=specialRules.casting,basic=classRules.casting;
  if(!basic&&!own||specialization&&!kept&&!own)return null;
  const rule={...basic,...own};if(rule.from&&level<rule.from)return null;
  let slots;
  if(rule.behind&&level<=rule.behind)slots=[...list(rule.first)];
  else slots=[...list(levelRow(base,rule.behind?level-rule.behind:level)?.slots)];
  if(rule.maxCircle)slots=slots.slice(0,rule.maxCircle);
  if(rule.circleFrom)slots=slots.map((value,index)=>level>=numeric(rule.circleFrom[index+1],99)?value:0);
  if(rule.extra!==false)extraSpells(abilityScore(data,rule.ability)).forEach((value,index)=>{if(slots[index])slots[index]+=value;});
  while(slots.length&&!slots.at(-1))slots.pop();
  return {...rule,slots,caster:rule.behind?Math.max(1,level-rule.behind):level};
}
export function spellCircle(spell,casting){
  const lists=object(spell?.data?.lists);if(casting?.exclusive&&lists[casting.exclusive])return whole(list(lists[casting.exclusive])[0],1);
  return whole(list(lists[casting?.list])[0]??list(Object.values(lists)[0])[0],0);
}
export const spellCircles=(spell,casting)=>[...new Set([...(casting?.exclusive?list(spell?.data?.lists?.[casting.exclusive]):[]),...list(spell?.data?.lists?.[casting?.list])])].map(Number).sort((a,b)=>a-b);
export const isExclusive=(spell,casting)=>!!casting?.exclusive&&!!spell?.data?.lists?.[casting.exclusive]&&!spell?.data?.lists?.[casting.list];
/** Whether worn armour stops this caster. */
export function armorStopsSpells(data){
  const {classRules,specialRules}=buildOf(data);if(specialRules.ownEquipment||!classRules.armorBlocksSpells)return false;
  const {armor,shield}=wornArmor(data);return !!(armor||shield);
}
export function memorize(data,spell,circle){
  const casting=castingOf(data),rows=list(data.memorized),max=whole(casting?.slots[circle-1]);
  if(!max)throw new RuleError('circle_unavailable');
  if(!spellCircles(spell,casting).some(value=>value<=circle))throw new RuleError('circle_unavailable');
  if(rows.filter(row=>row.circle===circle).length>=max)throw new RuleError('circle_full');
  data.memorized=[...rows,{id:crypto.randomUUID(),spellId:spell.id,circle,used:false}];return data;
}
export function castMemorized(data,id){
  const row=list(data.memorized).find(entry=>entry.id===id);if(!row||row.used)throw new RuleError('spell_spent');
  if(armorStopsSpells(data))throw new RuleError('armor_blocks_spell');row.used=true;return row;
}
const grown=(rule,level)=>{const steps=rule.from?Math.floor(Math.max(0,level-rule.from)/Math.max(1,numeric(rule.every,1))):Math.floor(level/Math.max(1,numeric(rule.every,1)));return steps*numeric(rule.per);};
/** Dice of one option of a spell at this caster level and circle. */
export function spellFormula(option,level,circle=null){
  return list(option.parts).map(part=>{
    let count=part.die?whole(part.base,1)+grown(part,level):0;if(part.max)count=Math.min(count,part.max);if(option.byCircle&&circle)count=whole(byLevel(option.byCircle,circle,count));
    const plus=object(part.bonus);let fixed=numeric(plus.base)+grown(plus,level);if(plus.max)fixed=Math.min(fixed,plus.max);
    if(!part.die)return {formula:String(fixed),type:part.type||''};
    return {formula:`${Math.max(1,count)}d${part.die}${plusText(fixed)}`,type:part.type||''};
  });
}
export function spellCount(option,level){
  const rule=option.count;if(!rule)return 1;let count=numeric(rule.base)+grown(rule,level);
  if(rule.max)count=Math.min(count,rule.max);return Math.max(numeric(rule.min,1),count);
}

// ---- hit points
export function hitDie(data){
  const level=levelOf(data),{classRules,specialRules}=buildOf(data);
  return {faces:whole(byLevel(specialRules.hitDieFrom,level,classRules.hitDie??8)),first:whole(classRules.hitDie,8),average:specialRules.averageHp&&level>=specialRules.averageHp.from?specialRules.averageHp.value:null};
}
/** Constitution counts on every level, and a level never gives less than 1. */
export function maximumHp(data){
  if(data.hpMode==='manual'||!buildOf(data).class)return Math.max(1,whole(data.bars?.bar_1?.max,1));
  const level=levelOf(data),con=modifier(abilityScore(data,'con')),rolls=list(data.hpRolls),more=whole(buildOf(data).specialRules.hpPerLevel),first=hitDie(data).first;let sum=0;
  for(let index=0;index<level;index++)sum+=Math.max(1,whole(index?rolls[index]:rolls[0]??first,1)+con)+more;
  return Math.max(1,sum);
}
export const hitPoints=data=>({value:whole(data.bars?.bar_1?.value),max:Math.max(0,whole(data.bars?.bar_1?.max))});
export function setHitPoints(data,value){data.bars={...data.bars,bar_1:{...data.bars?.bar_1,value:whole(value)}};return data;}
/** At 0 a character starts to agonize; a creature of the game master is simply out of the fight. */
export function takeDamage(data,amount,type='character'){
  const {value}=hitPoints(data),lost=Math.max(0,whole(amount));if(!lost)return {amount:0,down:value<=0};
  const next=Math.max(0,value-lost);setHitPoints(data,next);
  if(next===0&&value>0&&type==='character')data.dying={active:true,rounds:0,dead:false};
  else if(next===0&&type==='monster')data.dying={active:false,rounds:0,dead:true};
  return {amount:lost,down:next===0};
}
export function heal(data,amount){
  if(data.dying?.dead)return {amount:0};const {value,max}=hitPoints(data),next=Math.min(Math.max(max,value),value+Math.max(0,whole(amount)));
  setHitPoints(data,next);if(next>0)data.dying={active:false,rounds:0,dead:false};return {amount:next-value};
}
/** The end of a round: one test keeps the character alive for one more. */
export function agonize(data,success){
  if(!data.dying?.active)return data.dying;
  data.dying=success?{active:true,rounds:whole(data.dying.rounds)+1,dead:false}:{active:false,rounds:whole(data.dying.rounds),dead:true};return data.dying;
}
export function revive(data,value=1){data.dying={active:false,rounds:0,dead:false};setHitPoints(data,Math.max(1,whole(value,1)));return data;}
/** A new day: spells, daily uses and the natural healing of one hit point, or 1d3+1 with full rest. */
export function newDay(data,healing=1){
  data.used={};data.memorized=list(data.memorized).map(row=>({...row,used:false}));
  if(hitPoints(data).value>0)heal(data,healing);return data;
}
export function advanceEffects(data){
  let changed=false;
  for(const row of activeEffects(data)){const left=whole(row.data?.rounds);if(left<1)continue;changed=true;row.data.rounds=left-1;if(left===1)row.enabled=false;}
  return changed;
}

/** Players roll against the better of Dexterity and Wisdom. 1 always acts before the monsters, 20 after them. */
export const initiativeTarget=data=>Math.max(abilityScore(data,'dex'),abilityScore(data,'wis'))+(exhausted(data)?-2:0);
/** 1 or more acts before the monsters, 0 or less acts after them. */
export const initiativeFormula=data=>`${clamp(initiativeTarget(data),1,19)+1} - 1d20`;
export const MONSTER_INITIATIVE=0.5;
/** A monster whose text says it always loses the initiative acts after everyone. */
export const LAST_INITIATIVE=-20;
export const monsterInitiative=data=>(data?.abilities||[]).some(row=>row?.last)?LAST_INITIATIVE:MONSTER_INITIATIVE;

/** Values the sheet shows. Nothing here is saved, so a rule change never leaves an old number behind. */
export function derive(data,type='character'){
  if(type==='monster'){
    const hp=hitPoints(data),effects=key=>total(bonusRows(data,key));
    return {hp,ac:whole(data.ac,10)+effects('armorBonus'),jp:whole(data.jp,5)+effects('saveBonus'),attackBonus:effects('attackBonus'),damageBonus:effects('damageBonus'),conditions:conditionsOf(data)};
  }
  const mods=Object.fromEntries(ABILITIES.map(id=>[id,modifier(abilityScore(data,id))])),ba=attackBase(data);
  return {level:levelOf(data),mods,hp:hitPoints(data),hpMax:maximumHp(data),armor:armorClass(data),ba,
    bac:{value:ba.value+mods.str,rows:[...ba.rows,{key:'ability.str',value:mods.str}]},bad:{value:ba.value+mods.dex,rows:[...ba.rows,{key:'ability.dex',value:mods.dex}]},
    saves:Object.fromEntries(Object.keys(SAVES).map(id=>[id,saveValue(data,id)])),movement:movement(data),load:carrying(data),casting:castingOf(data),chances:chancesOf(data),
    abilities:abilitiesOf(data),nextXp:xpFor(data,levelOf(data)+1),canLevelUp:canLevelUp(data),sneak:sneakMultiplier(data),initiative:initiativeTarget(data),conditions:conditionsOf(data)};
}
/** The one derived number the table itself needs is the size of the hit point bar. */
export function settle(data,type='character'){
  if(type!=='character')return data;
  const max=maximumHp(data),before=hitPoints(data),fresh=data.bars?.bar_1?.value===undefined,grew=max-before.max;
  data.bars={...data.bars,bar_1:{...data.bars?.bar_1,max,value:fresh?max:before.max===before.value&&grew>0&&!data.dying?.active?max:Math.min(before.value,max)}};
  return data;
}

// ---- monsters
export function monsterDamage(attack){return validDice(attack?.damage)?String(attack.damage).trim():'';}
export function reactionBand(value){return value<=3?'hostile':value<=6?'threat':value<=9?'neutral':value<=11?'friendly':'ally';}
