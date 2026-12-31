// Presentation-only director. Existing game owns the clock, controls, animation, audio and simulation.
// Mutation observer only watches stage changes/shot label and adds an inert sibling to the existing canvas.
// It does not install input, scroll, audio, storage or timers. Only three local visual resources are preloaded.
const labels={fly:["01","球场航拍","AERIAL"],fans:["02","主场看台","SUPPORTERS"],crew:["03","球员通道","MATCHDAY"],net:["04","球网特写","PITCH SIDE"]};
let imported=false;
const artPaths={fans:"stands",crew:"tunnel",net:"net"},ready=new Set(),frames=new Map();
function preload(){if(imported)return;imported=true;for(const [cut,shot] of Object.entries(artPaths)){
 const im=new Image();frames.set(cut,im);im.fetchPriority="low";
 im.onload=()=>{ready.add(cut);render()};im.onerror=()=>{ready.delete(cut);render()};
 im.src="/assets/director-"+shot+".webp";
}}
function title(el,code) {
 if(!el||!labels[code])return;
 let visual=el.querySelector(':scope > .director-footage');
 if(!visual){visual=document.createElement('div');visual.className='director-footage';visual.setAttribute('aria-hidden','true');el.append(visual)}
 if(visual.dataset.cut!==code)visual.dataset.cut=code;visual.dataset.ready=String(ready.has(code));
 let overlay=el.querySelector(':scope > .director-shot');
 if(!overlay){
  overlay=document.createElement('div');overlay.className='director-shot';overlay.setAttribute('aria-hidden','true');
  const badge=document.createElement('span');badge.className='director-tag';
  const heading=document.createElement('b'),camera=document.createElement('small'),bars=document.createElement('span');bars.className='director-bars';
  for(let i=0;i<4;i++)bars.append(document.createElement('i'));
  overlay.append(badge,heading,camera,bars);el.append(overlay);
 }
 if(overlay.dataset.cut===code)return;
 overlay.dataset.cut=code;const [badge,heading,camera,bars]=overlay.children;
 badge.textContent='CAM '+labels[code][0];heading.textContent=labels[code][1];camera.textContent=labels[code][2];[...bars.children].forEach((x,i)=>x.classList.toggle('is-current',i===Number(labels[code][0])-1));
}
const entry=document.getElementById('root');
function render(){const film=entry.querySelector('.stadium-entry');if(film)preload();const c=film?.querySelector('.entry-film');const prev=entry.querySelector('.stadium-entry .director-shot');if(c&&labels[c.dataset.cut])title(c.closest('.stadium-entry'),c.dataset.cut);else{prev?.remove();film?.querySelector('.director-footage')?.remove()}}
let observer=new MutationObserver(records=>{if(records.some(r=>r.type==='attributes'&&r.target.classList?.contains('entry-film')||r.type==='childList'&&[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches('.stadium-entry,.entry-film')||n.querySelector?.('.stadium-entry,.entry-film'))))){render()}})
observer.observe(entry,{subtree:true,attributes:true,attributeFilter:['data-cut'],childList:true});render();
