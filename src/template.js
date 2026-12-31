// Preserve the supplied screen templates while letting React own the DOM.
// The strings come from the original local UI; user-provided fields are escaped there.
import React from 'react';

const names = {class:'className', for:'htmlFor', tabindex:'tabIndex', maxlength:'maxLength',
  inputmode:'inputMode', autocomplete:'autoComplete', readonly:'readOnly', colspan:'colSpan',
  rowspan:'rowSpan', 'stroke-width':'strokeWidth', 'fill-opacity':'fillOpacity',
  'stroke-linejoin':'strokeLinejoin'};
const booleans = new Set(['required','disabled','hidden','multiple','readonly','checked','selected']);
function styleObject(style){
  const out={};
  for(let i=0;i<style.length;i++){
    const name=style[i];
    out[name.startsWith('--')?name:name.replace(/-([a-z])/g,(_,x)=>x.toUpperCase())]=style.getPropertyValue(name);
  }
  return out;
}
function nodeToReact(node,key){
  if(node.nodeType===3) return node.textContent;
  if(node.nodeType!==1) return null;
  const tag=node.localName;
  const props={key};
  for(const a of node.attributes){
    if(a.name==='selected') continue;
    if(a.name==='style'){props.style=styleObject(node.style);continue;}
    if(a.name==='value'&&tag==='input'){props.defaultValue=a.value;continue;}
    if(a.name==='checked'&&tag==='input'){props.defaultChecked=true;continue;}
    props[names[a.name]||a.name] = booleans.has(a.name)?true:a.value;
  }
  if(tag==='select'){
    props.defaultValue=node.multiple?Array.from(node.selectedOptions,x=>x.value):node.value;
  }
  if(tag==='textarea'){props.defaultValue=node.textContent;return React.createElement(tag,props);}
  if(['input','img','br','hr','area','base','col','embed','link','meta','param','source','track','wbr'].includes(tag)) return React.createElement(tag,props);
  return React.createElement(tag,props,...Array.from(node.childNodes,(n,i)=>nodeToReact(n,i)));
}
export function template(html){
  const el=document.createElement('template');
  el.innerHTML=html;
  return Array.from(el.content.childNodes,(n,i)=>nodeToReact(n,i));
}
