import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rollLabel,parseLabel,labelWords,sameTarget} from '../rolls.js';
import {prepareInitiative,advanceCombatEffects} from '../combat-rules.js';
import {scaled} from '../chat-actions.js';
import {isDead} from '../death-marker.js';
import {pay} from '../builder.js';
import {mapScale,tokenBox,areaMarker,insideArea,originDistance} from '../area-template.js';
import {sceneTokens} from '../actions.js';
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
const held=(marker,...boxes)=>boxes.map(row=>insideArea(marker,row));
test('on hexagons an area covers creatures by the centres of their hexagons',()=>{
  const root=Math.sqrt(3),rowOf=index=>1/root+index*root/2-0.5;
  for(const [gridType,turned]of[['hex-vertical',false],['hex-horizontal',true]]){
    const hex=mapScale({gridSize:50,gridType,gridOffsetX:7,gridOffsetY:3}),at=(column,row,cells=1)=>{
      const along=column+row/2,down=rowOf(row);return tokenBox({gridX:turned?down:along,gridY:turned?along:down,cells},hex);};
    assert.equal(hex.grid,gridType);
    const middle=at(4,4),centre={x:middle.x,y:middle.y};
    assert.equal(middle.centres.length,1);assert.ok(Math.hypot(middle.centres[0].x-middle.x,middle.centres[0].y-middle.y)<1e-6);
    // The six neighbours are one cell away in every direction.
    const near=[[5,4],[3,4],[4,5],[4,3],[5,3],[3,5]].map(([column,row])=>at(column,row));
    for(const box of near)assert.ok(Math.abs(Math.hypot(box.x-middle.x,box.y-middle.y)-50)<1e-6);
    const ball=areaMarker({shape:'sphere',size:5},{aim:{x:centre.x+3,y:centre.y-2},scale:hex});
    assert.ok(Math.hypot(ball.origin.x-centre.x,ball.origin.y-centre.y)<1e-6,'The nearest hexagon centre is a point of origin.');
    assert.deepEqual(held(ball,middle,...near,at(6,4)),[true,true,true,true,true,true,true,false]);
    const corner=areaMarker({shape:'sphere',size:5},{aim:turned?{x:centre.x+29,y:centre.y+1}:{x:centre.x+1,y:centre.y+29},scale:hex});
    assert.ok(Math.abs(Math.hypot(corner.origin.x-centre.x,corner.origin.y-centre.y)-50/root)<1e-6,'So is the nearest corner.');
    assert.equal([middle,...near].filter(box=>insideArea(corner,box)).length,3);
    assert.equal(Math.round(originDistance(areaMarker({shape:'sphere',size:5},{aim:{x:at(7,4).x,y:at(7,4).y},scale:hex}),middle,hex)*10)/10,12.5);
    const aura=areaMarker({shape:'emanation',size:5,self:true},{caster:middle,scale:hex});
    assert.deepEqual(held(aura,...near),near.map(()=>true));
    const cube=areaMarker({shape:'cube',size:10},{aim:centre,scale:hex});assert.deepEqual([Math.round(cube.origin.x-centre.x),Math.round(cube.origin.y-centre.y)],[-50,-50]);
  }
  assert.equal(mapScale({gridSize:50,gridType:'toString'}).grid,'square');
});
test('a token whose actor the host hides stays among the targets',async()=>{
  const tokens=[{id:'a',actorId:'one',name:'Zeca'},{id:'b',actorId:null,name:''}],api={tokens:{state:async()=>({tokens})}};
  assert.deepEqual((await sceneTokens(api,'scene')).map(token=>token.id),['a','b']);assert.deepEqual(await sceneTokens(api,null),[]);
});
test('the coins, prices and lists declared for trade exist in the sheet and the catalog',()=>{
  const {trade,travel}=JSON.parse(readFileSync(new URL('../manifest.json',import.meta.url))).system,{packs}=JSON.parse(readFileSync(new URL('../compendiums/equipamento.json',import.meta.url)));
  assert.deepEqual(trade.coins.map(({path})=>path.replace('currency.','')).sort(),Object.keys(pay({pc:6543},0)).sort());
  const goods=packs.flatMap(pack=>pack.entries).filter(entry=>trade.items[0].types.includes(entry.type));
  assert.ok(goods.length>50);assert.ok(goods.every(entry=>entry.data.cost===undefined||Number.isInteger(entry.data.cost)));
  assert.equal(goods.find(entry=>entry.name==='Espada Longa').data.cost,1000);
  assert.deepEqual(travel.costs,{plains:1,hills:2,woods:2,desert:2,snow:3,swamp:3,mountains:4});
});
