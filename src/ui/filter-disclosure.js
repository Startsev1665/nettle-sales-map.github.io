export function mountFilterDisclosure({ button, group, toolbar, list, onClose }) {
 let animation, generation = 0, expanded = false;
 const motion = matchMedia('(prefers-reduced-motion: reduce)');
 function finish(open, token) {
  if(token !== generation)return;
  animation?.cancel(); animation = null;
  toolbar.classList.toggle('filters-expanded',open);
  group.style.removeProperty('height'); group.style.removeProperty('overflow');
 }
 function setOpen(open, { immediate = false } = {}) {
  const start = group.getBoundingClientRect().height;
  const scroll = list.scrollTop, token = ++generation;
  animation?.cancel(); animation = null; expanded = open;
  button.setAttribute('aria-expanded',String(open)); group.inert = !open;
  if(!open) { onClose(); if(group.contains(document.activeElement))button.focus(); }
  toolbar.classList.add('filters-expanded');
  group.style.removeProperty('height');
  const target = open ? group.getBoundingClientRect().height : 0;
  if(immediate || motion.matches || start === target) { finish(open,token); list.scrollTop = scroll; return; }
  group.style.overflow = 'clip';
  animation = group.animate([{height:`${start}px`,opacity:open?.45:1},{height:`${target}px`,opacity:open?1:0}],{duration:200,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'});
  list.scrollTop = scroll;
  animation.finished.then(()=>finish(open,token),()=>{});
 }
 const click=()=>setOpen(!expanded);
 button.addEventListener('click',click);
 const stopMotion=()=>{if(animation)setOpen(expanded,{immediate:true})};motion.addEventListener('change',stopMotion);
 return{setOpen,destroy(){generation++;animation?.cancel();button.removeEventListener('click',click);motion.removeEventListener('change',stopMotion);group.inert=false;group.style.removeProperty('overflow')}};
}
