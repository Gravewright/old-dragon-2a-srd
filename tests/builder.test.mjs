import test from 'node:test';
import assert from 'node:assert/strict';
import * as builder from '../builder.js';
import {hitPoints,levelOf,saveValue} from '../rules.js';
import {hero,own,find,people,spells,gear} from './support/srd.mjs';
const plan=(race,base,special=null,more={})=>({race:find(people,race,'race'),class:find(people,base,'class'),specialization:special&&find(people,special,'specialization'),abilities:{str:14,dex:12,con:13,int:15,wis:15,cha:9},talents:{},items:[],spells:[],currency:{po:100,pp:0,pc:0},...more});

test('prices leave the purse from gold down and never go below zero',()=>{
  assert.deepEqual(builder.pay({po:3,pp:2,pc:5},118),{po:2,pp:0,pc:7});
  assert.throws(()=>builder.pay({po:1},101),error=>error.code==='money');
});
test('a new fighter starts with full hit points, the change and what was bought in use',()=>{
  const data=builder.createCharacter({notes:'kept'},plan('Humano','Guerreiro',null,{items:[own('Espada Longa'),own('Flecha de Guerra','ammo',{quantity:20})]}));
  assert.equal(data.notes,'kept');assert.equal(levelOf(data),1);assert.deepEqual(hitPoints(data),{value:11,max:11});
  assert.equal(data.items[0].equipped,true);
  assert.equal(builder.purse(data.currency),10000-own('Espada Longa').data.cost-own('Flecha de Guerra','ammo').data.cost);
});
test('armour that stops the spells of the class stays in the pack',()=>{
  const items=[own('Adaga'),own('Armadura de Couro','armor')],worn=base=>builder.createCharacter({},plan('Humano',base,null,{items})).items.map(row=>!!row.equipped);
  assert.deepEqual(worn('Mago'),[true,false]);assert.deepEqual(worn('Clérigo'),[true,true]);
});
test('the thief spends two points plus the Dexterity modifier',()=>{
  const talents={armadilha:2,arrombar:2,escalar:2,furtividade:5,punga:2};
  assert.equal(builder.createCharacter({},plan('Humano','Ladrão',null,{abilities:{dex:13},talents})).talents.furtividade,5);
  assert.throws(()=>builder.createCharacter({},plan('Humano','Ladrão',null,{abilities:{dex:10},talents})),error=>error.code==='talent_points');
});
test('a level needs its roll, keeps the wound and adds what the die gave',()=>{
  const before=builder.createCharacter({},plan('Humano','Guerreiro'));before.bars.bar_1.value=4;
  assert.throws(()=>builder.levelUp(before,{}),error=>error.code==='hit_die');
  const after=builder.levelUp(before,{roll:6});assert.deepEqual(hitPoints(after),{value:11,max:18});assert.equal(levelOf(after),2);assert.equal(levelOf(before),1);
});
test('clerics learn the whole list of a new circle; mages write nothing by themselves',()=>{
  const cleric=hero({base:'Clérigo',level:3}),mage=hero({base:'Mago',level:3});
  const learned=builder.learnedSpells(cleric,spells);assert.ok(learned.length>12);assert.ok(learned.every(item=>item.data.lists.divina));
  assert.equal(builder.learnedSpells({...cleric,spells:learned},spells).length,0);assert.equal(builder.learnedSpells(mage,spells).length,0);
});
test('specializations follow the class and the race of the character',()=>{
  const names=(base,race)=>builder.specializationsOf(people.filter(item=>item.type==='specialization'),find(people,base,'class'),find(people,race,'race')).map(item=>item.name).sort();
  assert.ok(names('Guerreiro','Anão').includes('Anão Aventureiro'));assert.ok(!names('Guerreiro','Humano').includes('Anão Aventureiro'));
  assert.ok(names('Mago','Elfo').includes('Ilusionista'));
});
test('every race, class and specialization of the SRD can be created and reaches level 10',()=>{
  let built=0;const of=type=>people.filter(item=>item.type===type);
  for(const race of of('race'))for(const base of of('class'))for(const special of [null,...builder.specializationsOf(of('specialization'),base,race)]){
    let data=builder.createCharacter({},plan(race.name,base.name,special?.name));built++;
    for(let level=2;level<=10;level++)data=builder.levelUp(data,{roll:3,spells:builder.learnedSpells({...data,level},spells)});
    assert.equal(levelOf(data),10);assert.ok(hitPoints(data).max>=10);for(const id of ['jpd','jpc','jps'])assert.ok(saveValue(data,id).value>0);
  }
  assert.ok(built>60,String(built));
});
test('racial weapons exist in the equipment',()=>{
  for(const item of people.filter(row=>row.type==='specialization'&&row.data.rules?.racialWeapon))assert.ok(builder.racialWeapons(item.data.rules.racialWeapon,gear).length,item.name);
});
