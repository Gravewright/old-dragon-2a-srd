import {renderSources} from './sources.js';
import {about} from './about.js';

/** The books this table builds characters from, and whose rules these are: a button in the table's preferences. */
export function createSettings({api,system}){
  const {t,sources}=system,{signal}=api,doc=document,make=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  let window,opening;
  const open=()=>opening??=show().finally(()=>{opening=undefined;});
  api.settings.addSection(root=>{
    const button=make('button','od2-settings-open',t('settings')),notice=make('p','od2-notice');button.type='button';notice.setAttribute('role','alert');notice.hidden=true;root.append(button,notice);
    button.onclick=async()=>{button.disabled=true;notice.hidden=true;try{await open();}catch{if(!signal.aborted){notice.textContent=t('error.action');notice.hidden=false;}}finally{button.disabled=false;}};
    return api.i18n.onChange(()=>{button.textContent=t('settings');});
  },{for:'everyone'}).style(...system.styles);

  async function show(){
    if(window?.isConnected){window.focus();return;}
    const isGm=api.me.role==='gm';await sources.refresh();if(signal.aborted)return;
    const modal=window=system.openModal(t('settings')),form=make('form','od2-modal-body'),notice=make('p','od2-notice'),submit=make('button','od2-button od2-primary',t('save'));
    notice.setAttribute('role','alert');notice.hidden=true;submit.type='submit';submit.disabled=!isGm;
    let ids=[...sources.snapshot.selectedIds],list;
    const draw=()=>{const next=renderSources({doc,t,snapshot:{...sources.snapshot,selectedIds:ids},canEdit:isGm,onChange:value=>{ids=value;}});if(list)list.replaceWith(next);else form.append(next);list=next;};draw();
    form.append(notice,submit,about(doc,t,api));modal.append(form);
    form.onsubmit=async event=>{
      event.preventDefault();if(submit.disabled)return;submit.disabled=true;notice.hidden=true;
      try{await sources.save(ids);if(modal.isConnected)modal.close();}
      catch(error){if(!modal.isConnected)return;if(error.code==='conflict'){await sources.refresh().catch(()=>{});ids=[...sources.snapshot.selectedIds];draw();}notice.textContent=t(error.code==='conflict'?'conflict':'save.error');notice.hidden=false;submit.disabled=!isGm;}
    };
  }
}
