import {createSources,renderSources} from './sources.js';
import {createActorUpdates} from './sheet-updates.js';
import {createAreaPlacement} from './area-placement.js';
import {createChatActions} from './chat-actions.js';
import {createChatRolls} from './chat-rolls.js';
import {mountDeathMarkers} from './death-marker.js';
import {mountSheet,openModal} from './sheet.js';
import {mountTracker} from './tracker.js';
import {labelWords} from './rolls.js';
import {about} from './about.js';

let host,system,settingsModal,release;
const cancelled=()=>Object.assign(new Error('cancelled'),{code:'cancelled'});
export default {
  async start(context){
    if(!context.i18n?.register||!context.api?.i18n?.t)throw new Error('Old Dragon 2: SRD requires Gravewright VTT 0.4.6 or newer.');
    host=context;const {locales}=await context.assets.json('system.json');if(context.signal.aborted)throw cancelled();
    context.i18n.register(locales);for(const sheet of ['styles.css','board.css','tracker.css'])context.styles.use(sheet);
    const t=(key,args)=>context.i18n.t(key,args),{api,signal}=context;
    system={t,chatRolls:createChatRolls(),areas:createAreaPlacement({api,t}),actorUpdates:createActorUpdates(api,signal),sources:createSources(context)};
    system.chatActions=createChatActions({api,signal,chatRolls:system.chatRolls,words:labelWords(locales),t,openModal});
    release=api.events.on('compendiums.changed',({state}={})=>system?.sources.update(state));
  },
  register({register}){
    register('actor.sheet',{mode:'replace',types:['character','monster'],mount:block=>mountSheet(block,system)});
    register('item.sheet',{mode:'replace',mount:block=>mountSheet(block,system,true)});
    register('chat.log',{mode:'augment',mount:block=>{system.chatRolls.mount(block);system.chatActions.mount(block);}});
    register('scene.overlay',{mode:'augment',mount:block=>system.areas.mount(block)});
    register('combat.tracker',{mode:'replace',mount:block=>mountTracker(block,system)});
    register('scene.controls',{mode:'augment',mount:block=>mountDeathMarkers(block,system)});
  },
  /** The books this table builds characters from, and whose rules these are. */
  async customize(){
    if(settingsModal?.isConnected){settingsModal.focus();return;}
    const {t,sources}=system,{api,signal}=host,isGm=!!(await api.actors.state()).is_gm;await sources.refresh();if(signal.aborted)throw cancelled();
    const window=openModal(api,document,t('settings'),signal,t('close'));settingsModal=window;
    const form=document.createElement('form'),notice=document.createElement('p'),submit=document.createElement('button');form.className='od2-modal-body';notice.className='od2-notice';notice.role='alert';notice.hidden=true;submit.type='submit';submit.className='od2-button od2-primary';submit.textContent=t('save');submit.disabled=!isGm;
    let ids=[...sources.snapshot.selectedIds],list;
    const draw=()=>{const next=renderSources({doc:document,t,snapshot:{...sources.snapshot,selectedIds:ids},canEdit:isGm,onChange:value=>{ids=value;}});if(list)list.replaceWith(next);else form.append(next);list=next;};draw();
    form.append(notice,submit,about(document,t,host));window.append(form);
    form.onsubmit=async event=>{
      event.preventDefault();if(submit.disabled)return;submit.disabled=true;notice.hidden=true;
      try{await sources.save(ids);if(window.isConnected)window.close();}
      catch(error){if(!window.isConnected)return;if(error.code==='conflict'){await sources.refresh().catch(()=>{});ids=[...sources.snapshot.selectedIds];draw();}notice.textContent=t(error.code==='conflict'?'conflict':'save.error');notice.hidden=false;submit.disabled=!isGm;}
    };
  },
  stop(){settingsModal?.close(true);settingsModal=null;release?.();release=null;system?.sources.dispose?.();system?.actorUpdates.dispose();system?.chatRolls.stop();system=null;host=null;},
};
