import {createForms} from './forms.js';
import {rollLabel,rollResult} from './rolls.js';
import {EASE,RuleError,abilityScore,agonize,ammoFor,armorStopsSpells,attackFormula,attackOutcome,castingOf,damageFormula,derive,easeOf,exhausted,isExclusive,list,monsterDamage,numeric,plusText,saveValue,signed,sneakMultiplier,spellCount,spellFormula,testOutcome,validDice,weaponAttack,weaponKind,whole} from './rules.js';

const RECEIPTS=20,EASE_KEYS={'-5':'ease.veryHard','-2':'ease.hard',0:'ease.normal',2:'ease.easy',5:'ease.veryEasy'};
/** Areas of the rules are written in metres; the map markers are drawn in feet. */
const feet=metres=>metres/0.3;

/** Tokens somebody may read. The scene comes from the token window or from the map on screen. */
export async function sceneOf(api,context){if(context.sceneId)return context.sceneId;const maps=await api.maps.state();return maps?.navigatingMapId||maps?.activeMapId||null;}
export async function sceneTokens(api,sceneId){if(!sceneId)return [];return ((await api.tokens.state({mapId:sceneId})).tokens||[]).filter(token=>token.actorId);}

/** Change another sheet once: a conflict reads it again, a receipt already there ends the work. */
export async function changeSheet(api,target,change,receipt){
  for(let attempt=0;;attempt++){
    const scope=target.tokenId?{tokenId:target.tokenId}:{},view=await api.actors.sheet(target.actorId,scope);
    if(!view.canEdit)throw new RuleError('permission_denied');
    if(receipt&&list(view.data?.applied).includes(receipt))return {repeated:true,data:view.data};
    const data=structuredClone(view.data),result=change(data,view.actorType||view.type);
    if(receipt)data.applied=[...list(data.applied),receipt].slice(-RECEIPTS);
    try{await api.actors.saveSheet({actorId:target.actorId,tokenId:target.tokenId||null,name:view.name,version:view.version,sheetVersion:view.sheetVersion,data});return {result,data};}
    catch(error){if(error.code!=='conflict'||attempt===3)throw error;}
  }
}

/** Every roll of a sheet: attack, damage, tests, spells and the end of a round at 0 hit points. */
export function createActions({doc,t,api,context,areas,data,name,type,modal,commit,flush,sources}){
  const forms=createForms({doc,t}),{el}=forms;
  const failure=error=>error?.code&&api.i18n.has(`error.${error.code}`)?t(`error.${error.code}`):t('error.roll');
  const roll=async(expression,label,visibility='public')=>rollResult(await api.dice.roll(expression,{label,visibility},{requestId:crypto.randomUUID()}));
  const easeField=(value,change)=>forms.select(t('difficulty'),EASE.map(step=>[step,`${t(EASE_KEYS[step])}${step?` ${signed(step)}`:''}`]),easeOf(value),raw=>change(Number(raw)));
  const visibilityField=()=>forms.select(t('visibility'),[['public',t('visibility.public')],['gm',t('visibility.gm')]],'public');
  const own=token=>context.tokenId?token.id===context.tokenId:token.actorId===context.actorId;
  async function targets(){try{const scene=await sceneOf(api,context);return (await sceneTokens(api,scene)).filter(token=>!own(token));}catch{return [];}}
  const targetField=(tokens,change)=>tokens.length?forms.select(t('target'),[['',t('target.none')],...tokens.map(token=>[token.id,token.name||t('combat.unknownCombatant')])],'',change):null;
  /** The armour class is only known to who may open that sheet. */
  async function armorOf(token){
    if(!token?.canOpenSheet)return null;
    try{const view=await api.actors.sheet(token.actorId,{tokenId:token.id}),shown=derive(view.data,view.actorType||view.type);return typeof shown.ac==='number'?shown.ac:shown.armor?.value??null;}catch{return null;}
  }
  const outcomeText=(host,text,good)=>{const line=el('p',`od2-outcome${good===false?' od2-bad-outcome':''}`,text);line.role='status';host.append(line);return line;};
  const button=(text,run,cls='od2-button')=>{const node=el('button',cls,text);node.type='button';node.onclick=run;return node;};

  /** 1d20 or 1d6: succeeds on the target or less. */
  async function test({title,label,target,sides=20,ease=0,visibility='public',extra=0,after}){
    const window=modal(title),state={ease,extra};let goal;
    const {node,submit}=forms.form(window,t('roll'),async()=>{
      const limit=target+state.ease+numeric(bonus.value),result=await roll(`1d${sides}`,rollLabel(label,name(),{limit}),seen.value);
      const outcome=sides===20?testOutcome(result.natural,limit):result.total<=limit?'success':'failure';if(after)await after(outcome);window.close();
    },failure);
    const show=()=>{goal.textContent=`≤ ${target+state.ease+numeric(bonus.value)}`;};
    const difficulty=sides===20?easeField(ease,value=>{state.ease=value;show();}):null,bonus=forms.number(t('modifier'),extra,show,{min:-20,max:20}),seen=visibilityField();seen.input.value=visibility;
    goal=el('output','od2-goal');goal.setAttribute('aria-label',t('target.number'));
    node.prepend(goal,...(difficulty?[difficulty.node]:[]),bonus.node,seen.node);show();submit.focus();return window;
  }
  const save=(id,options={})=>test({title:t(`save.${id}`),label:id.toUpperCase(),target:saveValue(data(),id).value,ease:exhausted(data())?-2:0,...options});
  const monsterSave=()=>test({title:t('save.jp'),label:'JP',target:derive(data(),'monster').jp,ease:exhausted(data())?-2:0});
  const ability=id=>test({title:t(`ability.${id}`),label:t(`ability.${id}`),target:abilityScore(data(),id),ease:exhausted(data())?-2:0});
  /** The rules let only the game master see some of these results. */
  const chance=(label,{value,secret})=>test({title:label,label,target:value,sides:6,visibility:secret?'gm':'public'});
  const morale=()=>quick('2d6',t('morale'),whole(data().morale,7));
  async function quick(expression,word,limit){await roll(expression,rollLabel(word,name(),{limit}),'gm');}
  function reaction(){
    const window=modal(t('reaction')),{node,submit}=forms.form(window,t('roll'),async()=>{await roll(`2d6${plusText(whole(bonus.value))}`,rollLabel(t('reaction'),name()),'gm');window.close();},failure),bonus=forms.number(t('reaction.modifier'),0,()=>{},{min:-10,max:10});
    node.prepend(bonus.node);submit.focus();
  }

  /** Damage of a hit. The label tells the table where it goes and which save halves it. */
  async function damage({name:source,dice,bonus=0,critical=false,multiplier=1,maximum=false,target='',save:saved='',half=false,healing=false,visibility='public'}){
    const expression=healing?`max(0, ${dice}${plusText(bonus)})`:damageFormula(dice,bonus,{critical,multiplier,maximum});
    return roll(expression,rollLabel(t(healing?'healing':'damage'),source,{save:saved,half,target}),visibility);
  }
  /** One window for the attack and for its damage. */
  async function attack({title,plan,bonusOf,diceOf,fields=[],times=1,sneak=0,ease=0,spend}){
    const window=modal(title);window.classList.add('od2-attack');
    const tokens=await targets(),state={ease,critical:false,done:0};
    const {node,submit,attempt}=forms.form(window,t('attack.roll'),async()=>{
      const token=tokens.find(row=>row.id===goal?.value);
      if(open.value){await hurt(token);return;}
      const result=await roll(attackFormula(bonusOf()+whole(extra.value),state.ease),rollLabel(t('attack'),title,{target:token?.name}),seen.value),outcome=attackOutcome(result.total,result.natural,await armorOf(token));
      if(spend)await spend();state.done++;state.critical=outcome==='critical';results(result,outcome,token);
    },failure);
    const extra=forms.number(t('modifier'),0,()=>show(),{min:-20,max:20}),seen=visibilityField(),goal=targetField(tokens),open=forms.check(t('attack.defenceless'),false,()=>{submit.textContent=t(open.value?'damage.roll':'attack.roll');}),stealth=sneak>1?forms.check(`${t('attack.sneak')} ×${sneak}`,false):null;
    const difficulty=easeField(ease,value=>{state.ease=value;show();}),formula=el('output','od2-goal'),outcome=el('div','od2-results');formula.setAttribute('aria-label',t('roll.formula'));
    const show=()=>{formula.textContent=attackFormula(bonusOf()+whole(extra.value),state.ease).replace(/-/g,'−');};
    async function hurt(token,critical=false){
      const {dice,bonus,save:saved,half}=diceOf();if(!validDice(dice))throw new RuleError('formula_invalid');
      await damage({name:title,dice,bonus,critical,multiplier:stealth?.value?sneak:1,maximum:open.value,target:token?.name,save:saved,half,visibility:seen.value});
      if(state.done>=times||open.value)window.close();else outcome.replaceChildren();
    }
    function results(result,kind,token){
      outcome.replaceChildren();outcomeText(outcome,`${result.total}${kind?` · ${t(`outcome.${kind}`)}`:''}`,kind!=='miss'&&kind!=='fumble');
      const crit=forms.check(t('outcome.critical'),kind==='critical'),row=el('div','od2-row');
      const strike=button(t('damage.roll'),()=>void attempt(()=>hurt(token,crit.value)),'od2-button od2-primary');row.append(crit.node,strike);if(kind!=='fumble')outcome.append(row);
      submit.textContent=times>1&&state.done<times?`${t('attack.next')} ${state.done+1}/${times}`:t('attack.again');submit.classList.remove('od2-primary');if(kind!=='miss'&&kind!=='fumble')strike.focus();
    }
    node.prepend(formula,...[goal,difficulty,extra,...fields.map(field=>typeof field==='function'?field(show):field),seen,open,stealth].filter(Boolean).map(field=>field.node),outcome);show();submit.focus();
  }
  function weapon(item){
    const kind=weaponKind(item),shots=kind==='shot'?ammoFor(data(),item):[],state={ammo:shots.find(row=>row.equipped)||shots[0]||null,ranged:false,twoHanded:false};
    if(kind==='shot'&&!shots.length)throw new RuleError('no_ammo');
    const plan=()=>weaponAttack(data(),item,state),fields=[];
    if(shots.length)fields.push(show=>forms.select(t('itemType.ammo'),shots.map(row=>[row.id,`${row.name} ×${numeric(row.quantity,1)}`]),state.ammo.id,value=>{state.ammo=shots.find(row=>row.id===value);show();}));
    if(kind==='thrown')fields.push(show=>forms.select(t('attack.mode'),[['melee',t('attack.melee')],['thrown',t('attack.thrown')]],'melee',value=>{state.ranged=value==='thrown';show();}));
    if(item.data?.versatile)fields.push(show=>forms.check(t('attack.twoHanded'),false,value=>{state.twoHanded=value;show();}));
    const first=plan();
    return attack({title:item.name,fields,ease:first.ease_,sneak:sneakMultiplier(data()),bonusOf:()=>plan().bonus,diceOf:()=>{const now=plan();return {dice:now.dice,bonus:now.hurt.reduce((sum,row)=>sum+row.value,0)};},
      spend:state.ammo?()=>commit(draft=>{const row=list(draft.items).find(entry=>entry.id===state.ammo.id);if(row)row.quantity=Math.max(0,numeric(row.quantity,1)-1);}):null});
  }
  /** Monsters that fight with a weapon of the game master's choice take its dice. */
  async function monsterAttack(row){
    const shown=derive(data(),'monster'),state={dice:monsterDamage(row)};let fields=[];
    if(!state.dice){
      const weapons=row.weapon&&sources?(await sources.load(['weapon']).catch(()=>[])).filter(item=>validDice(item.data?.damage)):[],typed=forms.text(t('damage'),'',value=>{state.dice=value.trim();},{max:20});
      if(weapons.length){const pick=forms.select(t('itemType.weapon'),[['',t('target.none')],...weapons.map(item=>[item.data.damage,`${item.name} · ${item.data.damage}`])],'',value=>{state.dice=typed.input.value=value;});fields=[pick,typed];}else fields=[typed];
    }
    return attack({title:row.name,fields,times:Math.max(1,whole(row.times,1)),ease:exhausted(data())?-2:0,bonusOf:()=>whole(row.bonus)+shown.attackBonus,diceOf:()=>({dice:state.dice,bonus:shown.damageBonus+whole(row.weaponBonus)})});
  }
  /** A breath, a poison or a grip: spend the use and roll what the text prints. */
  async function monsterAbility(row){
    const left=row.uses?whole(row.uses)-whole(data().used?.[row.name]):null;if(left===0)throw new RuleError('spell_spent');
    if(row.uses)await commit(draft=>{draft.used={...draft.used,[row.name]:whole(draft.used?.[row.name])+1};});
    if(row.damage&&validDice(row.damage))await damage({name:row.name,dice:row.damage,save:row.save||'',half:!!row.half});
    else await api.chat.send({text:[`${name()} · ${row.name}${row.save?` · ${row.save.toUpperCase()}`:''}`,row.text].filter(Boolean).join('\n').slice(0,1990)});
  }

  // ---- spells
  /** `spend` marks the memorized copy, the daily use or the slot before anything is rolled. */
  function cast(spell,{circle,spend,spent=false,done=new Map(),placed=null,problem=null}){
    const rule=spell.data?.mechanics,casting=castingOf(data()),level=casting?.caster||1,exclusive=isExclusive(spell,casting);
    const options=rule?.options||(validDice(spell.data?.roll)?[{name:'',formula:spell.data.roll,half:spell.data.saveEffect==='reduz'}]:[]),healing=(rule?.kind||spell.data?.rollKind)==='healing',saved=spell.data?.saveType||'';
    const window=modal(spell.name),state={cast:spent,done},blocked=armorStopsSpells(data());window.classList.add('od2-cast');
    const facts=el('dl','od2-facts');for(const [key,value] of [['spell.circle',circle?`${circle}º`:''],['range',spell.data?.range],['duration',spell.data?.duration],['spell.save',spell.data?.save]])if(value){const row=el('div');row.append(el('dt','',t(key)),el('dd','',value));facts.append(row);}
    const {node,submit,attempt}=forms.form(window,t('spell.cast'),async()=>{
      if(blocked)throw new RuleError('armor_blocks_spell');
      await spend();state.cast=true;await flush();
      await api.chat.send({text:[`${name()} · ${spell.name}${circle?` · ${t('spell.circle')} ${circle}`:''}`,[spell.data?.range&&`${t('range')}: ${spell.data.range}`,spell.data?.duration&&`${t('duration')}: ${spell.data.duration}`,saved&&`${saved.toUpperCase()}${exclusive?` ${signed(-2)}`:''}`].filter(Boolean).join(' · ')].filter(Boolean).join('\n')});
      draw();if(!options.length)window.close();
    },failure);
    const rolls=el('div','od2-results'),text=el('div','od2-reading');for(const line of String(spell.data?.description||'').split(/\n+/).filter(Boolean))text.append(el('p','',line));
    node.prepend(facts,text);submit.before(rolls);if(blocked){submit.disabled=true;submit.dataset.locked='true';outcomeText(rolls,t('error.armor_blocks_spell'),false);}
    /** An open window blocks the map, so it leaves while somebody aims and comes back with the spell already cast. */
    async function place(option){
      const scene=await sceneOf(api,context);if(!scene||!areas?.available(scene))throw new RuleError('areaSceneRequired');
      const tokens=await sceneTokens(api,scene),caster=tokens.find(own)?.id||null,metres=/^(\d+)/.exec(spell.data?.range||'');window.close();
      const covers=[...doc.querySelectorAll('.gw-window')].filter(node=>node.querySelector('.od2-sheet')),before=covers.map(node=>node.style.visibility);let area=placed,problem=null;
      for(const node of covers)node.style.visibility='hidden';
      try{
        const chosen=await areas.place({sceneId:scene,casterId:caster,template:{shape:'sphere',size:feet(option.area)},range:metres&&caster?feet(Number(metres[1])):null});
        if(chosen){if(area)await areas.remove(area.scene,area.ids);area={scene,ids:await areas.show(scene,chosen.markers,{title:spell.name})};}
      }catch(error){problem=error;}
      finally{covers.forEach((node,index)=>{node.style.visibility=before[index];});}
      cast(spell,{circle,spend,spent:true,done:state.done,placed:area,problem});
    }
    function draw(){
      rolls.replaceChildren();submit.hidden=state.cast;if(!state.cast)return;
      for(const [index,option] of options.entries()){
        const parts=option.formula?[{formula:option.formula,type:''}]:spellFormula(option,level,circle),dice=parts.map(part=>part.formula).join(' + '),total=spellCount(option,level),used=state.done.get(index)||0,line=el('div','od2-row od2-cast-line');
        line.append(el('strong','',[option.name,dice.replace(/-/g,'−')].filter(Boolean).join(' · ')));
        if(option.area)line.append(button(t('area.place'),()=>void attempt(()=>place(option))));
        if(option.attack)line.append(button(t('attack.roll'),()=>spellAttack(option,index,parts)));
        else line.append(button(`${t(healing?'healing.roll':'damage.roll')}${total>1?` ${Math.min(used+1,total)}/${total}`:''}`,()=>void attempt(async()=>{
          await damage({name:spell.name,dice,healing,save:option.half||option.save?option.save||saved||'jp':'',half:!!option.half});state.done.set(index,used+1);draw();}),'od2-button od2-primary'));
        rolls.append(line);
      }
    }
    function spellAttack(option,index,parts){
      const shown=derive(data()),near=['own','touch'].includes(option.attack),base=near?shown.bac.value:shown.bad.value,more=option.attackBonus?Math.floor(level/numeric(option.attackBonus.every,1))*numeric(option.attackBonus.per):0;
      void attack({title:spell.name,times:spellCount(option,level),ease:exhausted(data())?-2:0,bonusOf:()=>(option.attack==='own'?shown.ba.value:base)+more,diceOf:()=>({dice:parts.map(part=>part.formula).join(' + '),bonus:0,save:option.half?saved:'',half:!!option.half})});
    }
    draw();if(problem)outcomeText(rolls,failure(problem),false);if(!submit.disabled&&!state.cast)submit.focus();
  }
  async function useHealing(item){
    await damage({name:item.name,dice:item.data.healing,healing:true});
    if(item.data?.category==='potion')await commit(draft=>{const row=list(draft.items).find(entry=>entry.id===item.id);if(row)row.quantity=Math.max(0,numeric(row.quantity,1)-1);});
  }

  // ---- 0 hit points
  async function endRound(){
    const dying=data().dying;if(!dying?.active)return;
    const limit=Math.max(saveValue(data(),'jpc').value,saveValue(data(),'jps').value),result=await roll('1d20',rollLabel(t('dying'),name(),{limit}));
    await commit(draft=>{agonize(draft,testOutcome(result.natural,limit)==='success');});
  }
  const knockout=async()=>{await roll('1d6',rollLabel(t('attack.knockout'),name(),{limit:Math.max(1,derive(data()).mods.str)}));};
  const healRoll=async(expression,label)=>(await roll(expression,rollLabel(t('healing'),label))).total;
  return {healRoll,test,save,monsterSave,ability,chance,morale,reaction,weapon,monsterAttack,monsterAbility,cast,useHealing,endRound,knockout,damage,failure};
}
