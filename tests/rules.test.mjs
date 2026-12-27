import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../rules.js';
import {hero,own,find,spells,people} from './support/srd.mjs';
const sum=(data,id)=>rules.saveValue(data,id).value;

test('ability modifiers follow table 2.1',()=>{
  assert.deepEqual([2,3,4,5,6,8,9,12,13,14,15,16,17,18,19,20].map(rules.modifier),[-3,-3,-2,-2,-1,-1,0,0,1,1,2,2,3,3,4,4]);
  assert.deepEqual([12,13,15,17,19].map(rules.extraSpells),[[],[1],[1,1],[2,1,1],[2,2,1]]);
});
test('hit points use the fixed first level and never add less than one',()=>{
  assert.equal(rules.maximumHp(hero({scores:{con:15}})),12);
  assert.equal(rules.maximumHp(hero({base:'Mago',level:3,scores:{con:3},hpRolls:[4,1,4]})),3);
  assert.equal(rules.maximumHp(hero({special:'Bárbaro',level:2,hpRolls:[10,6]})),20);
  assert.equal(rules.hitDie(hero({race:'Anão',special:'Anão Aventureiro',level:3})).faces,12);
});
test('armour class adds armour, shield and Dexterity, and halves what a class cannot wear',()=>{
  const data=hero({scores:{dex:16},items:[own('Cota de Malha','armor'),own('Escudo','armor')]});
  assert.equal(rules.armorClass(data).value,17);
  assert.equal(rules.armorClass(hero({base:'Ladrão',scores:{dex:16},items:data.items})).value,14);
  assert.equal(rules.armorClass(hero({base:'Ladrão',special:'Ranger',level:3,items:[own('Escudo','armor')]})).value,11);
});
test('load counts strength or constitution, the backpack and the coins',()=>{
  const data=hero({scores:{str:14},items:[own('Mochila'),own('Espada Longa'),own('Armadura de Placas')],currency:{po:250}});
  assert.deepEqual(rules.carrying(data),{value:7,max:19,over:false});
  data.currency.po=1500;assert.equal(rules.carrying(data).over,true);assert.equal(rules.movement(data).value,6);assert.equal(rules.exhausted(data),true);
});
test('attacks separate melee, thrown and shot weapons',()=>{
  const data=hero({level:4,scores:{str:16,dex:14}});
  const sword=rules.weaponAttack(data,own('Espada Longa'));assert.equal(sword.bonus,6);assert.equal(rules.damageFormula(sword.dice,sword.hurt.reduce((a,b)=>a+b.value,0)),'max(1, 1d8 + 2)');
  const dagger=rules.weaponAttack(data,own('Adaga'),{ranged:true});assert.equal(dagger.bonus,5);assert.equal(dagger.hurt[0].value,2);
  const bow=rules.weaponAttack(data,own('Arco Longo'),{ammo:own('Flecha de Guerra')});assert.equal(bow.bonus,5);assert.equal(bow.dice,'1d8');assert.deepEqual(bow.hurt,[]);assert.deepEqual(bow.types,['piercing']);
  assert.equal(rules.weaponAttack(data,own('Espada Bastarda'),{twoHanded:true}).dice,'1d10');
});
test('mastery grows with the fighter and freezes for the specialists',()=>{
  const sword=own('Espada Longa'),axe=own('Machado');
  const at=(level,special)=>rules.masteryBonus(hero({level,special,mastery:['espada-longa']}),sword);
  assert.deepEqual([at(1),at(3),at(10),at(10,'Bárbaro'),at(10,'Anão Aventureiro')],[1,2,3,1,0]);
  assert.equal(rules.masteryBonus(hero({level:10,masteryGroups:['slashing']}),axe),3);
});
test('races and specialists change damage and difficulty',()=>{
  assert.equal(rules.weaponAttack(hero({race:'Halfling',base:'Ladrão'}),own('Adaga'),{ranged:true}).ease_,2);
  assert.equal(rules.weaponAttack(hero({race:'Halfling',base:'Ladrão',special:'Halfling Aventureiro',level:6,racialWeapon:'adaga'}),own('Adaga'),{ranged:true}).ease_,5);
  assert.equal(rules.weaponAttack(hero({race:'Elfo'}),own('Arco Curto'),{ammo:own('Flecha de Caça')}).hurt[0].value,1);
  assert.equal(rules.weaponAttack(hero({base:'Mago'}),own('Espada Longa')).ease_,-2);
  assert.equal(rules.weaponAttack(hero({special:'Arqueiro',level:3,scores:{str:18}}),own('Arco Curto'),{ammo:own('Flecha de Caça')}).hurt[0].value,3);
});
test('damage multiplies the dice before the fixed bonus and never drops below one',()=>{
  assert.equal(rules.damageFormula('1d6',3,{critical:true}),'max(1, 1d6 * 2 + 3)');
  assert.equal(rules.damageFormula('1d6',0,{critical:true,multiplier:3}),'max(1, 1d6 * 6)');
  assert.equal(rules.damageFormula('2d6',-1,{maximum:true}),'max(1, 12 - 1)');
  assert.throws(()=>rules.damageFormula('1d6;drop',0),error=>error.code==='formula_invalid');
  assert.deepEqual([rules.attackOutcome(25,20,99),rules.attackOutcome(15,8,15),rules.attackOutcome(16,9,15),rules.attackOutcome(40,1,3),rules.attackOutcome(14,8,null)],['critical','miss','hit','fumble',null]);
  assert.deepEqual([rules.testOutcome(1,-4),rules.testOutcome(20,25),rules.testOutcome(12,12),rules.testOutcome(13,12)],['success','failure','success','failure']);
});
test('saves add class, ability, race and specialist',()=>{
  assert.equal(sum(hero({scores:{con:16},race:'Anão',special:'Bárbaro'}),'jpc'),10);
  assert.equal(sum(hero({saveChoice:'jps'}),'jps'),6);assert.equal(sum(hero({race:'Meio-Elfo',saveChoice:'jps'}),'jps'),5);
});
test('casters receive the slots of the table and of their ability',()=>{
  const slots=options=>rules.castingOf(hero(options))?.slots;
  assert.deepEqual(slots({base:'Clérigo',level:3,scores:{wis:16}}),[3,2]);
  assert.deepEqual(slots({base:'Clérigo',special:'Proscrito',level:9}),undefined);
  assert.equal(slots({base:'Clérigo',special:'Proscrito',level:10}).length,1);
  assert.equal(slots({special:null}),undefined);
  assert.deepEqual(slots({base:'Mago',race:'Elfo',special:'Elfo Aventureiro',level:3}),[1]);
  assert.deepEqual(slots({base:'Mago',race:'Elfo',special:'Elfo Aventureiro',level:6}),slots({base:'Mago',level:1}));
  assert.equal(slots({base:'Mago',special:'Bruxo',level:5,scores:{int:18}}).length,2);
  assert.equal(slots({base:'Ladrão',special:'Ranger',level:5}),undefined);
});
test('spells are memorized, cast once and come back on a new day',()=>{
  const missile={...find(spells,'Mísseis Mágicos'),id:'m1'},data=hero({base:'Mago',spells:[missile],bars:{bar_1:{value:4,max:4}}});
  rules.memorize(data,missile,1);assert.throws(()=>rules.memorize(data,missile,1),error=>error.code==='circle_full');
  rules.castMemorized(data,data.memorized[0].id);assert.throws(()=>rules.castMemorized(data,data.memorized[0].id),error=>error.code==='spell_spent');
  rules.newDay(data);assert.equal(data.memorized[0].used,false);
  data.items=[own('Escudo','armor')];assert.throws(()=>rules.castMemorized(data,data.memorized[0].id),error=>error.code==='armor_blocks_spell');
});
test('spell dice grow as the text says',()=>{
  const option=(name,index=0)=>find(spells,name).data.mechanics.options[index],dice=(name,level,index,circle)=>rules.spellFormula(option(name,index),level,circle).map(row=>row.formula);
  assert.deepEqual(dice('Bola de Fogo',7),['7d6']);assert.deepEqual(dice('Bola de Fogo',12),['10d6']);
  assert.deepEqual(dice('Mísseis Mágicos',3),['1d4 + 3']);assert.deepEqual([1,3,4,7,10,13].map(level=>rules.spellCount(option('Mísseis Mágicos'),level)),[1,1,2,3,4,5]);
  assert.deepEqual(dice('Relâmpago',6),['4d8']);assert.deepEqual(dice('Relâmpago',6,1),['4d6']);assert.deepEqual(dice('Relâmpago',6,2),['3d4']);
  assert.deepEqual(dice('Curar Ferimentos',9,0,5),['3d8']);assert.deepEqual(dice('Bom Fruto',10),['8']);
  assert.deepEqual(dice('Convocar Relâmpagos',9),['8d8']);assert.deepEqual(rules.spellCount(option('Flecha de Chamas'),10),2);
});
test('thieves start at two in six and receive points at 1, 3, 6 and 10',()=>{
  const data=hero({base:'Ladrão',level:3,scores:{dex:16},talents:{punga:3}});
  assert.deepEqual(rules.talentPoints(data),{total:6,spent:1});assert.equal(rules.chancesOf(data).find(row=>row.id==='ouvir-ruidos').value,3);
  assert.equal(rules.chancesOf(hero({race:'Halfling',base:'Ladrão'})).find(row=>row.id==='furtividade').value,3);
  assert.equal(rules.chancesOf(hero({race:'Halfling'})).find(row=>row.id==='furtividade').value,2);
  assert.deepEqual([1,6,10].map(level=>rules.sneakMultiplier(hero({base:'Ladrão',level}))),[2,3,4]);assert.equal(rules.sneakMultiplier(hero({base:'Ladrão',special:'Ranger'})),0);
});
test('a character at zero agonizes until a test fails; a monster falls',()=>{
  const data=hero({bars:{bar_1:{value:5,max:10}}});rules.takeDamage(data,9);assert.deepEqual([rules.hitPoints(data).value,data.dying.active],[0,true]);
  rules.agonize(data,true);assert.equal(data.dying.rounds,1);rules.heal(data,3);assert.equal(data.dying.active,false);
  rules.takeDamage(data,3);rules.agonize(data,false);assert.equal(data.dying.dead,true);assert.equal(rules.heal(data,5).amount,0);rules.revive(data);assert.equal(rules.hitPoints(data).value,1);
  const orc={bars:{bar_1:{value:5,max:5}}};rules.takeDamage(orc,5,'monster');assert.equal(orc.dying.dead,true);
});
test('experience follows race, specialist column and one level at a time',()=>{
  const data=hero();rules.gainXp(data,1000);assert.equal(data.xp,1100);assert.equal(rules.xpFor(data,2),2000);assert.equal(rules.xpFor(hero({special:'Bárbaro'}),2),2500);
  data.xp=9000;assert.equal(rules.canLevelUp(data),true);assert.equal(rules.xpAfterLevel(data,2),3000);
});
test('the hit point bar follows the maximum',()=>{
  const data=rules.settle(hero({scores:{con:14}}));assert.deepEqual(data.bars.bar_1,{max:11,value:11});data.bars.bar_1.value=6;data.level=2;data.hpRolls=[10,4];rules.settle(data);assert.deepEqual(data.bars.bar_1,{max:16,value:6});
});
test('every class and specialist of the SRD derives at every level',()=>{
  const bases=Object.fromEntries(people.filter(row=>row.type==='class').map(row=>[row.data.identifier,row.name]));
  for(const special of [null,...people.filter(row=>row.type==='specialization')])for(const base of special?[bases[special.data.base]]:Object.values(bases))for(let level=1;level<=10;level++){
    const data=hero({base,special:special?.name,level}),view=rules.derive(data);
    assert.ok(view.bac.value>=0&&view.hpMax>=1&&view.saves.jpc.value>=5,`${base} ${special?.name} ${level}`);
  }
});
