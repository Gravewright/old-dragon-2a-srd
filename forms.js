/** Small form controls shared by the sheets, the roll windows and the builder. */
export function createForms({doc,t}){
  const el=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  function wrap(label,input,cls='od2-field'){const node=el('label',cls),name=el('span','',label);if(input.type==='checkbox')node.append(input,name);else node.append(name,input);input.setAttribute('aria-label',label);return node;}
  /** Every control answers with {node,input,value}. */
  function select(label,options,value,change=()=>{}){
    const input=el('select');for(const [id,text] of options){const option=el('option','',text);option.value=String(id);input.append(option);}
    input.value=String(value);if(input.selectedIndex<0&&value!==''&&value!==undefined&&value!==null){const option=el('option','',String(value));option.value=String(value);input.append(option);input.value=String(value);}
    if(input.selectedIndex<0)input.selectedIndex=0;input.onchange=()=>change(input.value);return {node:wrap(label,input),input,get value(){return input.value;}};
  }
  function number(label,value,change=()=>{},{min=-1e6,max=1e6,step=1,placeholder=''}={}){
    const input=el('input');input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);input.value=value===null||value===undefined?'':String(value);if(placeholder)input.placeholder=placeholder;
    input.oninput=()=>{if(input.validity.valid)change(input.value===''?null:Number(input.value));};return {node:wrap(label,input),input,get value(){return input.value===''||!input.validity.valid?0:Number(input.value);}};
  }
  function text(label,value,change=()=>{},{long=false,max=long?10000:300}={}){
    const input=el(long?'textarea':'input');if(!long)input.type='text';input.maxLength=max;input.value=value??'';input.oninput=()=>change(input.value);const node=wrap(label,input);if(long)node.classList.add('od2-field-wide');return {node,input,get value(){return input.value;}};
  }
  function check(label,value,change=()=>{}){
    const input=el('input');input.type='checkbox';input.checked=!!value;input.onchange=()=>change(input.checked);return {node:wrap(label,input,'od2-checkbox'),input,get value(){return input.checked;}};
  }
  function checks(label,options,values,change=()=>{}){
    const box=el('fieldset','od2-checks'),chosen=new Set(values);box.append(el('legend','',label));
    for(const [id,name] of options){const item=check(name,chosen.has(id),on=>{if(on)chosen.add(id);else chosen.delete(id);change([...chosen]);});item.input.value=id;box.append(item.node);}
    return {node:box,get value(){return [...chosen];}};
  }
  /** One submit at a time; a failure stays written in the window. */
  function form(modal,submitLabel,run,message){
    const node=el('form','od2-modal-body'),notice=el('p','od2-notice'),submit=el('button','od2-button od2-primary',submitLabel);notice.role='alert';notice.hidden=true;submit.type='submit';let busy=false;
    const attempt=async task=>{if(busy)return;busy=true;submit.disabled=true;notice.hidden=true;try{await task();}catch(error){notice.textContent=message(error);notice.hidden=false;}finally{busy=false;submit.disabled=submit.dataset.locked==='true';}};
    node.onsubmit=event=>{event.preventDefault();void attempt(run);};node.append(notice,submit);modal.append(node);return {node,submit,notice,attempt};
  }
  return {el,wrap,select,number,text,check,checks,form};
}
