import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rollLabel,parseLabel,labelWords,sameTarget} from '../rolls.js';
import {prepareInitiative,advanceCombatEffects} from '../combat-rules.js';
import {scaled} from '../chat-actions.js';
import {isDead} from '../death-marker.js';
import {hero,monsters,find} from './support/srd.mjs';
const locales=Object.fromEntries(['en','pt-BR','es'].map(id=>[id,JSON.parse(readFileSync(new URL(`../locales/${id}.json`,import.meta.url)))])),words=labelWords(locales);

test('a label says the roll, the save and the target in every language, within 48 characters',()=>{
  for(const messages of Object.values(locales)){
    const text=rollLabel(messages.damage,'Baforada de Fogo do Dragão Ancião',{save:'jpd',half:true,target:'Capitão da Guarda de Vento-Norte'});
    assert.ok(text.length<=48,text);const read=parseLabel(text,words);
    assert.equal(read.kind,'damage');assert.equal(read.save,'jpd');assert.equal(read.half,true);assert.ok(sameTarget('Capitão da Guarda de Vento-Norte',read.target));
  }
  assert.deepEqual(parseLabel('Stealth · Zeca ≤ 2',words).limit,2);assert.equal(sameTarget('Orc','Orc'),true);assert.equal(sameTarget('Orc Chefe','Orc'),false);
});
test('initiative: 1d20 under the better of Dexterity and Wisdom decides who acts before the monsters',()=>{
  const score=(expression,face)=>{const [left]=expression.split(' - ');return Number(left)-face;};
  const {expression}=prepareInitiative(hero({scores:{dex:9,wis:14}}),'character');
  assert.ok(score(expression,14)>.5);assert.ok(score(expression,15)<.5);
  for(const wis of [1,30]){const edge=prepareInitiative(hero({scores:{dex:1,wis}}),'character').expression;assert.ok(score(edge,1)>.5);assert.ok(score(edge,20)<.5);}
  assert.deepEqual(prepareInitiative(find(monsters,'Orc').data,'monster'),{expression:'0.5',secret:true});
  const zombie=Number(prepareInitiative(find(monsters,'Zumbi').data,'monster').expression);assert.ok(zombie<score(expression,20));
});
test('an effect counted in rounds ends in the turn of its owner',()=>{
  const data=hero({effects:[{id:'a',name:'Escudo',type:'effect',enabled:true,data:{rounds:1}},{id:'b',name:'Bênção',type:'effect',enabled:true,data:{}}]});
  assert.equal(advanceCombatEffects(data,{isCurrent:false,phase:'end'}).changed,false);assert.equal(advanceCombatEffects(data,{isCurrent:true,phase:'start'}).changed,false);
  const {data:next,changed}=advanceCombatEffects(data,{isCurrent:true,phase:'end'});assert.equal(changed,true);assert.deepEqual(next.effects.map(row=>row.enabled),[false,true]);assert.equal(data.effects[0].enabled,true);
});
test('half damage never drops below one and immunity takes nothing',()=>{
  assert.deepEqual([scaled(7,.5),scaled(1,.5),scaled(9,2),scaled(9,0),scaled(0,1)],[3,1,18,0,0]);
});
test('a monster dies at zero; a character only when the test failed',()=>{
  const down={bars:{bar_1:{value:0,max:8}}};assert.equal(isDead(down,'monster'),true);assert.equal(isDead(down,'character'),false);assert.equal(isDead({...down,dying:{dead:true}},'character'),true);
});
