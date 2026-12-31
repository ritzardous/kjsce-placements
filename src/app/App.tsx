import { experienceInvitation } from '../procedures/experience-invitation';
import { ExperienceInvitation } from '../procedures/ExperienceInvitation';
import DeveloperNote from './DeveloperNote';
import SupportPage from './SupportPage';
import { rememberExperienceOrigin } from './navigation-context';
import { NotificationProvider } from '../notifications/notification-store';
import { ThemeProvider } from '../ui/ThemeControl';
import { FetchLoader } from '../ui/FetchLoader';
import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import Dashboard from '../dashboard/Dashboard';
import { analyticsNavigationKey, analyticsPage, trackPage } from '../lib/analytics';
import { trackVercelPage } from '../lib/vercel-analytics';
import { AuthProvider, useAuth } from '../lib/auth';
import { Home, Landing, Account, PortalShell } from './Portal';
import {rememberBatch,selectedBatch,batchHref} from './statistics-navigation';
import {hiddenYears,statisticsPages} from './routing';
import { useRoute } from './routing';
const Opportunities = lazy(() => import('../opportunities/Opportunities'));
const Procedures = lazy(() => import('../procedures/Procedures'));
const AdminWorkspace = lazy(() => import('../admin/AdminWorkspace'));
const communityLoading = <PortalShell active="procedures"><FetchLoader label="Loading community…"/></PortalShell>;
function Application() {
  const route = useRoute();
  const auth = useAuth();
  const companyTarget = route.page === 'procedures' && route.parameter === 'company' ? new URLSearchParams(location.hash.split('?')[1]).get('company') : null;
  useEffect(()=>{const capture=(event:MouseEvent)=>{const anchor=(event.target as HTMLElement).closest?.('a[href]');if(anchor instanceof HTMLAnchorElement)rememberExperienceOrigin(auth.user?.uid,anchor);};document.addEventListener('click',capture,true);return()=>document.removeEventListener('click',capture,true);},[auth.user?.uid]);
  useEffect(() => {
    const page = analyticsPage(route, {
      ready: auth.ready, allowed: auth.allowed, invitation: Boolean(experienceInvitation(location.hash)),
      redirecting: ['contributions', 'alumni'].includes(route.page)
        || (auth.allowed && route.page === 'statistics' && Boolean(selectedBatch()))
        || (auth.allowed && statisticsPages.includes(route.page) && hiddenYears.has(route.year)),
    });
    trackPage(page, analyticsNavigationKey(route, page, location.hash));
    trackVercelPage(page, analyticsNavigationKey(route, page, location.hash));
  }, [route.page, route.parameter, route.year, companyTarget, auth.ready, auth.allowed]);
  useEffect(()=>{if(!auth.allowed)return;if(statisticsPages.includes(route.page)&&hiddenYears.has(route.year)){location.replace('#home');return;}rememberBatch(route);if(route.page==='statistics'&&selectedBatch())location.replace(batchHref(selectedBatch()!));},[auth.allowed,route.page,route.year]);
  useEffect(() => {
    if (auth.ready && auth.allowed && ['login', 'landing'].includes(route.page)) location.replace('#home');
    if (auth.ready && !auth.allowed && route.page === 'login') location.replace('#landing');
  }, [auth.ready, auth.allowed, route.page]);
  useEffect(() => {
    if (['landing','login','home','statistics','account'].includes(route.page)) {
      document.title = ['landing', 'login'].includes(route.page)
        ? 'Placd | KJSCE & KJSSE Placement Stats and Interviews'
        : route.page === 'account'
          ? 'My Account · placd.xyz'
          : 'placd.xyz';
    }
  }, [route.page]);
  useEffect(() => {
    if (route.page === 'contributions') location.replace('#procedures/contributions');
    if (route.page === 'alumni') location.replace('#statistics');
  }, [route.page]);
  const invitation=experienceInvitation(location.hash);
  if (!auth.allowed && invitation) return <ExperienceInvitation company={invitation}/>;
  if (route.page === 'about') return <DeveloperNote section={route.parameter} signedIn={auth.allowed}/>;
  if (route.page === 'support') return <SupportPage signedIn={auth.allowed}/>;
  if (!auth.ready) return <div className="login-page session-loading"><FetchLoader variant="session" label="Getting your session ready…"/></div>;
  if (!auth.allowed) return <Landing deepLink={!['landing', 'login'].includes(route.page)} />;
  if (route.page === 'home' || route.page === 'landing' || route.page === 'login') return <Home />;
  if (route.page === 'statistics') return selectedBatch()?<PortalShell active="statistics"><FetchLoader label="Opening your selected batch…"/></PortalShell>:<Home statisticsOnly />;
  if(statisticsPages.includes(route.page)&&hiddenYears.has(route.year))return <Home />;
  if (route.page === 'opportunities') return <Suspense fallback={<FetchLoader label="Loading opportunities…"/>}><Opportunities key={route.parameter || 'board'} id={route.parameter} /></Suspense>;
  if (route.page === 'procedures') return <Suspense fallback={communityLoading}><Procedures parameter={route.parameter} draftId={new URLSearchParams(location.hash.split('?')[1]).get('draft') || undefined} /></Suspense>;
  if (route.page === 'admin') return <Suspense fallback={communityLoading}><AdminWorkspace section={route.parameter}/></Suspense>;
  if (route.page === 'account' || route.page === 'contributions') return <Account />;
  if (route.page === 'alumni') return <Home statisticsOnly />;
  if (statisticsPages.includes(route.page)) return <Dashboard route={route} />;
  return <PortalShell active="home"><section className="portal-welcome"><h1>Page not found</h1><p>Choose a placement year or another section from Home.</p><a className="portal-link" href="#home">Back to Home ↗</a></section></PortalShell>;
}
class AppBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <div className="portal-shell app-recovery"><main className="portal-main" role="alert"><span className="eyebrow">LET’S GET YOU BACK</span><h1>This page could not load.</h1><p>Reload to get the latest app files. Your saved writing stays in your account.</p><div className="procedure-actions"><button className="action-button" onClick={() => location.reload()}>Reload app</button><a href="#home">Back to Home</a></div></main></div> : this.props.children;
  }
}
export default function App() {
  const route = useRoute();
  return <ThemeProvider><AuthProvider><NotificationProvider><AppBoundary key={statisticsPages.includes(route.page) ? 'dashboard' : route.page}><Application /></AppBoundary></NotificationProvider></AuthProvider></ThemeProvider>;
}
