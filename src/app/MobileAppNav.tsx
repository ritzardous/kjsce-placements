import {ProfileAvatar} from '../ui/ProfileAvatar';
import {AppIcon} from '../ui/AppIcon';
import {useAuth} from '../lib/auth';
import {useEffect,useLayoutEffect,useRef} from 'react';
import {useStatisticsHref,statisticsSections} from './statistics-navigation';
import {routeHref} from '../dashboard/components';
// Route changes can remount the navigation when switching between page shells.
let previousTab = -1;
// Sampled unit-mass springs, 640/38 for the leading edge and 150/16 for the trailing edge.
const dockLead = 'linear(0, 0.099, 0.303, 0.521, 0.707, 0.846, 0.937, 0.991, 1.018, 1.027, 1.027, 1.022, 1.016, 1.010, 1.006, 1.003, 1.001, 1.000, 0.999, 0.999, 1)';
const dockTrail = 'linear(0, 0.066, 0.219, 0.406, 0.589, 0.748, 0.873, 0.963, 1.021, 1.053, 1.066, 1.065, 1.057, 1.045, 1.032, 1.021, 1.012, 1.005, 1.000, 0.997, 1)';

export function MobileAppNav({active,statisticsHref,year,section}:{active:string;statisticsHref?:string;year?:number;section?:string}) {
 const {user}=useAuth();
 const remembered=useStatisticsHref(),dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const close=()=>dialog.current?.close();window.addEventListener('hashchange',close);return()=>window.removeEventListener('hashchange',close);},[]);
 const items=[
 {key:'statistics',label:'Statistics',href:statisticsHref||remembered,path:'M4 20h16M6 16V9m6 7V4m6 12v-5'},
 {key:'procedures',label:'Experiences',href:'#procedures',path:'M4 4h6a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H4V4Zm16 0h-4a3 3 0 0 0-3 3v14a3 3 0 0 1 3-3h4V4Z'},
 {key:'account',label:'Account',href:'#account',path:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2'}
 ];
 const nav = useRef<HTMLElement>(null), indicator = useRef<HTMLSpanElement>(null);
 const selected = section ? 0 : items.findIndex(item => item.key === active);
 useLayoutEffect(() => {
   const from = previousTab;
   const bar = nav.current, highlight = indicator.current;
   if (!bar || !highlight || from < 0 || selected < 0 || from === selected ||
       !matchMedia('(max-width: 720px) and (prefers-reduced-motion: no-preference)').matches) {
     previousTab = selected;
     return;
   }

   const tabs = bar.querySelectorAll<HTMLElement>(':scope > a, :scope > button');
   const start = tabs[from], end = tabs[selected];
   if (!start || !end) return;
   const edges = (tab: HTMLElement) => ({
     left: `${tab.offsetLeft}px`,
     right: `${bar.clientWidth - tab.offsetLeft - tab.offsetWidth}px`,
   });
   const first = edges(start), last = edges(end);
   const movingRight = selected > from;
   const animateEdge = (edge: 'left' | 'right', leading: boolean) =>
     highlight.animate([{ [edge]: first[edge] }, { [edge]: last[edge] }], {
       duration: leading ? 400 : 650,
       easing: leading ? dockLead : dockTrail,
       fill: 'both',
     });
   highlight.style.top = `${end.offsetTop}px`;
   highlight.style.height = `${end.offsetHeight}px`;
   const animations = [animateEdge('left', !movingRight), animateEdge('right', movingRight)];
   bar.dataset.switching = 'true';
   function stop() {
     delete bar!.dataset.switching;
     animations.forEach(animation => animation.cancel());
   }
   // A loading shell or Strict Mode can tear down the effect before it paints.
   // Keep the last settled tab as the origin until both edges arrive.
   void Promise.all(animations.map(animation => animation.finished)).then(() => {
     previousTab = selected;
     stop();
   }, () => {});
   return stop;
 }, [selected]);
 return <><nav ref={nav} className="mobile-app-nav" aria-label="Quick navigation"><span ref={indicator} className="mobile-nav-switch" aria-hidden="true"/>{items.map(item=>{
 const content=<>{item.key==='account'?<ProfileAvatar user={user} compact/>:<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={item.path}/></svg>}<span>{item.label}</span></>;
 return item.key==='statistics'&&section?<button key={item.key} type="button" aria-current="page" aria-haspopup="dialog" aria-description="Open Overview, Companies, Branches and Career explorer" onClick={()=>dialog.current?.showModal()}>{content}<span className="mobile-statistics-hint" aria-hidden="true">More options<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 14 6-6 6 6"/></svg></span></button>:<a key={item.key} href={item.href} aria-current={active===item.key?'page':undefined}>{content}</a>;
 })}</nav><dialog ref={dialog} className="mobile-statistics-sheet" aria-labelledby="mobile-statistics-title"><div className="mobile-sheet-heading"><h2 id="mobile-statistics-title">Class of {year}</h2><button type="button" autoFocus onClick={()=>dialog.current?.close()}>Close</button></div><nav aria-label="Statistics sections">{statisticsSections.map(([key,label])=><a key={key} href={routeHref(key,year)} aria-current={section===key?'page':undefined} onClick={()=>dialog.current?.close()}>{label}<span aria-hidden="true">→</span></a>)}</nav><a className="batch-back" href="#home" onClick={()=>dialog.current?.close()}><AppIcon name="back"/><span>All batches</span></a></dialog></>;
}
