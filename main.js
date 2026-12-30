import {createSources} from './sources.js';
import {createActorUpdates} from './sheet-updates.js';
import {createAreaPlacement} from './area-placement.js';
import {createChatActions} from './chat-actions.js';
import {createChatRolls} from './chat-rolls.js';
import {mountDeathMarkers} from './death-marker.js';
import {createSettings} from './settings.js';
import {lifetime,loadStyles,openModal} from './host.js';
import {mountSheet} from './sheet.js';
import {mountTracker} from './tracker.js';
import {labelWords} from './rolls.js';

export default {
  async setup(api){
    const {signal,storage}=api,t=(key,args)=>api.i18n.t(key,args);
    const [{locales},styles]=await Promise.all([api.assets.json('system.json'),loadStyles(api,['styles.css','board.css','tracker.css'])]);
    api.i18n.register(locales);
    const system={t,styles,openModal:(title,options)=>openModal({api,styles},title,options),
      chatRolls:createChatRolls({api,styles}),areas:createAreaPlacement({api,t,signal,styles}),
      actorUpdates:createActorUpdates(api,signal),sources:createSources({api,storage,signal})};
    createChatActions({api,signal,chatRolls:system.chatRolls,words:labelWords(locales),t,openModal:system.openModal}).follow();
    api.compendiums.onChange(({state})=>system.sources.update(state));
    api.onStop(()=>{system.actorUpdates.dispose();system.chatRolls.stop();});

    api.sheet.replace((root,sheet)=>{
      const {kind,actor,item,token}=sheet,{signal,end}=lifetime(api);
      sheet.size(kind==='item'?{width:600,height:'content'}:{width:840,height:720});
      const context={itemId:item?.id,actorId:actor?.id,actorType:actor?.type,tokenId:token?.id,role:api.me.role};
      // A sheet that cannot be drawn says why; the next one still opens.
      void mountSheet({root,context,api,signal,storage,sheet},system,kind==='item').catch(error=>{
        if(signal.aborted)return;
        if(!error.code)console.error(error);
        const notice=document.createElement('p');notice.className='od2-notice';notice.setAttribute('role','alert');
        notice.textContent=t(error.code&&api.i18n.has(`error.${error.code}`)?`error.${error.code}`:'error.action');root.replaceChildren(notice);
      });
      return end;
    }).style(...styles);

    api.combat.replace(root=>{
      const {signal,end}=lifetime(api);let stop=()=>{},shown;
      // The panel stays while the member moves between scenes; each scene has its own encounter.
      const follow=sceneId=>{
        if(!sceneId||sceneId===shown)return;
        stop();shown=sceneId;const scene=lifetime(api);stop=scene.end;
        void mountTracker({root,api,storage,signal:scene.signal,context:{sceneId,role:api.me.role}},system).catch(error=>{if(!scene.signal.aborted)console.error(error);});
      };
      follow(api.map.scene?.id);
      const watch=api.combat.onChange(payload=>follow(payload.sceneId));
      signal.addEventListener('abort',()=>{watch.remove();stop();},{once:true});
      return end;
    }).style(...styles);

    api.map.onOpen(({scene})=>{
      const {signal,end}=lifetime(api);
      mountDeathMarkers({api,storage,context:{sceneId:scene.id,role:api.me.role},signal},system);
      return end;
    });

    createSettings({api,system});
  },
};
