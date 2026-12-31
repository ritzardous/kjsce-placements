import {ProfileAvatar} from '../ui/ProfileAvatar';
import {AppIcon,type IconName} from '../ui/AppIcon';
import {useAuth} from '../lib/auth';
import {useEffect,useLayoutEffect,useRef} from 'react';
import {useStatisticsHref,statisticsSections} from './statistics-navigation';
import {routeHref} from '../dashboard/components';
// Route changes can remount the navigation when switching between page shells.
const sectionIcons: Record<string, IconName> = {overview:'chart',companies:'building',branches:'branches',explore:'compass'};
let previousTab = -1;
let interrupted: {left: number; width: number; time: number} | undefined;

export function MobileAppNav({active,statisticsHref,year,section}:{active:string;statisticsHref?:string;year?:number;section?:string}) {
 const {user}=useAuth();
 const remembered=useStatisticsHref(),dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const close=()=>dialog.current?.close();window.addEventListener('hashchange',close);return()=>window.removeEventListener('hashchange',close);},[]);
 const items=[
 {key:'statistics',label:'Statistics',href:statisticsHref||remembered,path:'M4 20h16M6 16V9m6 7V4m6 12v-5'},
 {key:'procedures',label:'Experiences',href:'#procedures',path:'M4 4h6a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H4V4Zm16 0h-4a3 3 0 0 0-3 3v14a3 3 0 0 1 3-3h4V4Z'},
 {key:'opportunities',label:'Opportunities',href:'#opportunities',path:'M3 7h18v13H3zM8 7V4h8v3M3 12h18m-9 0v3'},
 {key:'account',label:'Account',href:'#account',path:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2'}
 ];
 const nav = useRef<HTMLElement>(null), indicator = useRef<HTMLSpanElement>(null);
 const selected = section ? 0 : items.findIndex(item => item.key === active);
 useLayoutEffect(() => {
   const from = previousTab;
   const bar = nav.current, highlight = indicator.current;
   if (!bar || !highlight || selected < 0) {
     if (bar) delete bar.dataset.indicator;
     previousTab = selected;
     interrupted = undefined;
     return;
   }

   const tabs = bar.querySelectorAll<HTMLElement>(':scope > a, :scope > button');
   const destination = tabs[selected];
   if (!destination) return;
   const phone = matchMedia('(max-width: 720px)');
   const motion = matchMedia('(max-width: 720px) and (prefers-reduced-motion: no-preference)');
   const bounds = (tab: HTMLElement) => {
     const rect = tab.getBoundingClientRect();
     const dock = bar.getBoundingClientRect();
     return { left: rect.left - dock.left - bar.clientLeft, width: rect.width,
       top: rect.top - dock.top - bar.clientTop, height: rect.height };
   };
   const transform = (left: number, scale = 1) => `translate3d(${left}px,0,0) scaleX(${scale})`;
   const position = () => {
     const target = bounds(destination);
     highlight.style.top = `${target.top}px`;
     highlight.style.width = `${target.width}px`;
     highlight.style.height = `${target.height}px`;
     highlight.style.transform = transform(target.left);
     return target;
   };
   bar.dataset.indicator = 'true';
   let target = position();
   const start = tabs[from];
   const resume = interrupted && performance.now() - interrupted.time < 650 ? interrupted : undefined;
   interrupted = undefined;
   let animation: Animation | undefined;

   if (motion.matches && target.width && (resume || (start && from !== selected))) {
     const origin = resume ?? bounds(start);
     const distance = target.left - origin.left;
     const stretch = Math.min(Math.abs(distance) * .16, target.width * .24);
     const frames = Array.from({length: 17}, (_, index) => {
       const progress = index / 16;
       const extraWidth = stretch * Math.sin(Math.PI * progress) ** 2;
       const width = origin.width + (target.width - origin.width) * progress + extraWidth;
       const left = origin.left + distance * progress - extraWidth / 2;
       return {transform: transform(left, width / target.width)};
     });
     animation = highlight.animate(frames, {duration: 340, easing: 'cubic-bezier(.25,.65,.35,1)'});
   }

   if (phone.matches) previousTab = selected;
   function resetPosition() {
     animation?.cancel();
     target = position();
     previousTab = selected;
   }
   const observer = new ResizeObserver(() => {
     const next = bounds(destination);
     if (next.left !== target.left || next.width !== target.width ||
         next.top !== target.top || next.height !== target.height) resetPosition();
   });
   observer.observe(destination);
   motion.addEventListener('change', resetPosition);
   return () => {
     if (animation?.playState === 'running' && highlight.isConnected) {
       // Resume from the rendered position when a quick switch interrupts the slide.
       const {left, width} = bounds(highlight);
       interrupted = {left, width, time: performance.now()};
     }
     animation?.cancel();
     observer.disconnect();
     motion.removeEventListener('change', resetPosition);
   };
 }, [selected]);
 return <><nav ref={nav} className="mobile-app-nav" aria-label="Quick navigation"><span ref={indicator} className="mobile-nav-switch" aria-hidden="true"/>{items.map(item=>{
 const opensSections = item.key === 'statistics' && Boolean(section);
 const content=<>{item.key==='account'?<ProfileAvatar user={user} compact/>:<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={item.path}/></svg>}<span className="mobile-nav-label">{item.label}{opensSections && <AppIcon name="chevronUp" className="mobile-statistics-hint"/>}</span></>;
 return opensSections?<button key={item.key} type="button" aria-current="page" aria-haspopup="dialog" aria-description="Open Overview, Companies, Branches and Career explorer" onClick={()=>dialog.current?.showModal()}>{content}</button>:<a key={item.key} href={item.href} aria-current={active===item.key?'page':undefined}>{content}</a>;
 })}</nav><dialog ref={dialog} className="mobile-statistics-sheet" aria-labelledby="mobile-statistics-title"><div className="mobile-sheet-heading"><h2 id="mobile-statistics-title">Class of {year}</h2><button type="button" autoFocus aria-label="Close" onClick={()=>dialog.current?.close()}><AppIcon name="close"/></button></div><nav aria-label="Statistics sections">{statisticsSections.map(([key,label])=><a key={key} href={routeHref(key,year)} aria-current={section===key?'page':undefined} onClick={()=>dialog.current?.close()}><span className="mobile-section-icon"><AppIcon name={sectionIcons[key] ?? 'compass'}/></span><span>{label}</span>{section===key && <AppIcon name="check" className="mobile-section-current"/>}</a>)}</nav><a className="batch-back" href="#home" onClick={()=>dialog.current?.close()}><AppIcon name="back"/><span>All batches</span></a></dialog></>;
}
