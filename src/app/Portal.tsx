import { lazy, Suspense } from 'react';
import { HomeExperienceCard } from '../procedures/HiringNow';
import { SeasonStatus } from '../ui/SeasonStatus';
import { ProductFooter } from '../ui/ProductFooter';
import LandingPage from '../landing/LandingPage';
import {AppUtilities} from '../ui/AppUtilities';
import { ProfileAvatar } from '../ui/ProfileAvatar';
import { useEffect, useState, type ReactNode } from 'react';
import AuthControls from './AuthControls';
import { useAuth } from '../lib/auth';
import { loadDashboard } from '../dashboard/repository';
import { academicYear, date, routeHref } from '../dashboard/components';
import { parseRoute, visibleYears } from './routing';
import {useStatisticsHref} from './statistics-navigation';

import { MobileAppNav } from './MobileAppNav';
import { AppIcon } from '../ui/AppIcon';
import { useScrollHeader } from '../ui/useScrollHeader';
import { LaunchTrafficNotice } from '../ui/LaunchTrafficNotice';

const HomeOpportunityCard = lazy(() => import('../opportunities/Opportunities').then(module => ({ default: module.HomeOpportunityCard })));
const areas = [['statistics', 'Placement Statistics'], ['procedures', 'Company Procedures'], ['opportunities', 'Opportunities']];
export function AreaNav({ active }: { active: string }) {
  const statisticsHref=useStatisticsHref();
  return <nav className="area-nav" aria-label="App"><div className="area-switcher">{areas.map(([key, label]) => <a key={key} href={key==='statistics'?statisticsHref:`#${key}`} aria-current={active === key ? 'page' : undefined}><AppIcon name={key==='statistics'?'chart':key==='opportunities'?'briefcase':'book'}/><span>{label}</span></a>)}</div></nav>;
}
function Brand() { return <a className="brand" href="#home" aria-label="placd.xyz home"><span className="brand-mark workspace-brand-mark" aria-hidden="true"><span>p</span><span className="brand-star">✳</span></span><span className="brand-name">placd.xyz</span></a>; }
export function AppHeader({ active, batchPicker = false }: { active: string; batchPicker?: boolean }) {
  const header = useScrollHeader();
  return <>
    <header ref={header} className="app-header" data-collapsed="false"><div className="app-header-inner">
      <Brand/>
      {active !== 'home' && <a className="home-control" href="#home" aria-label="Go to the year selection" title="Go to the year selection"><AppIcon name="home"/></a>}
      <AuthControls/>
    </div></header>
    <LaunchTrafficNotice />
    {!batchPicker && <div className="workspace-area-navigation"><AreaNav active={active}/></div>}
  </>;
}
export function PageBack({ href, label }: { href: string; label: string }) {
  return <a className="back-link page-back" href={href}><AppIcon name="back"/>{label}</a>;
}
export function PortalFooter() { return <ProductFooter/>; }
export function PortalShell({ active, children, writing = false, batchPicker = false, back, sectionNavigation }: { active: string; children: ReactNode; writing?:boolean; batchPicker?: boolean; back?: { href:string; label:string }; sectionNavigation?: ReactNode }) {
  const inProcedures = active === 'procedures' && Boolean(parseRoute().parameter);
  return <div className={`portal-shell${writing?' writing-workspace':''}`} data-app-page={active}><a className="skip-link" href="#portal-main" onClick={event => { event.preventDefault(); document.getElementById('portal-main')?.focus(); }}>Skip to content</a><AppHeader active={active} batchPicker={batchPicker}/><main className="portal-main" id="portal-main" tabIndex={-1}>{sectionNavigation}{active !== 'home' && active !== 'admin' && !writing && <PageBack href={back?.href ?? (inProcedures ? '#procedures' : '#home')} label={back?.label ?? (inProcedures ? 'Company Procedures' : 'Home')}/>}{children}</main><PortalFooter />{!writing&&<MobileAppNav active={active}/>}<AppUtilities/></div>;
}
export function Landing({ deepLink = false }: { deepLink?: boolean }) { return <LandingPage deepLink={deepLink}/>; }
function PlacementDataSync() {
  const [updated, setUpdated] = useState('');
  useEffect(() => {
    let active = true;
    void loadDashboard(2027).then(({ metadata }) => {
      if (active && typeof metadata.source_updated_at === 'string') {
        setUpdated(metadata.source_updated_at.slice(0, 10));
      }
    }).catch(() => { /* Batch selection stays available if the publication cannot load. */ });
    return () => { active = false; };
  }, []);
  return <p className="placement-data-sync" title={updated ? `Class of 2027 data synced ${date(updated, true)}` : undefined}>
    <span className="placement-data-sync-icon"><AppIcon name="clock" /></span>
    <span className="placement-data-sync-copy">
      <span>Latest data sync <span aria-hidden="true">·</span> Class of 2027</span>
      <span className="placement-data-sync-date">{updated ? <time dateTime={updated}>{date(updated, true)}</time> : <span aria-label="Sync date unavailable">—</span>}</span>
    </span>
  </p>;
}
export function YearChoices() {
  return <section aria-labelledby="years-title">
    <div className="portal-section-heading batch-picker-heading">
      <h2 id="years-title">Choose a batch</h2>
      <PlacementDataSync />
    </div>
    <div className="year-grid">{visibleYears.map(year => <a className={`year-card home-card ${year === 2027 ? 'year-card-live' : ''}`} key={year} href={routeHref('overview',year)}>
      <div className="year-card-top"><span>{academicYear(year)}</span>{year === 2027 && <SeasonStatus />}</div>
      <h3>Class of {year}</h3><span className="year-card-link">View statistics <span aria-hidden="true">↗</span></span>
    </a>)}</div>
  </section>;
}
export function Home({ statisticsOnly = false }: { statisticsOnly?: boolean }) {
  const { user } = useAuth();
  return <PortalShell active={statisticsOnly ? 'statistics' : 'home'} batchPicker><section className="portal-welcome"><h1>{statisticsOnly ? 'Placement Statistics' : `Welcome${user?.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}.`}</h1></section><YearChoices />{!statisticsOnly && <><HomeExperienceCard/><Suspense fallback={null}><HomeOpportunityCard/></Suspense></>}</PortalShell>;
}
export function Account() {
  const { user, admin, busy, error, profileError, logout } = useAuth();
  const accountDate = (value: string | undefined) => value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not available';
  return <PortalShell active="account"><section className="portal-welcome"><span className="eyebrow">YOUR PERSONAL SPACE</span><h1>My Account</h1><p>Manage your profile and experiences.</p></section>
    <section className="account-details" aria-labelledby="account-details-title"><div className="profile-identity"><ProfileAvatar user={user}/><div><span className="eyebrow">YOUR ACCOUNT</span><h2 id="account-details-title">{user?.displayName || 'Your profile'}</h2><p>{user?.email}</p></div><span className="profile-connected"><AppIcon name="check"/>Google connected</span></div>{profileError&&<p className="procedure-note" role="status">Your account details could not be saved yet. We will try again automatically.</p>}<details className="profile-account-meta"><summary>Account information</summary><dl className="account-fields"><div><dt>Name</dt><dd>{user?.displayName || 'Not provided'}</dd></div><div><dt>Email</dt><dd>{user?.email || 'Not provided'}</dd></div><div><dt>Sign-in method</dt><dd>Google</dd></div><div><dt>Email verification</dt><dd>{user?.emailVerified ? 'Verified' : 'Not verified'}</dd></div><div><dt>Account created</dt><dd>{accountDate(user?.metadata.creationTime)}</dd></div><div><dt>Last sign-in</dt><dd>{accountDate(user?.metadata.lastSignInTime)}</dd></div></dl></details><button className="text-button profile-signout" disabled={busy} onClick={() => void logout()}><AppIcon name="logout"/>{busy ? 'Signing out...' : 'Sign out'}</button>{error && <p className="auth-message" role="alert">{error}</p>}</section>
    <nav className="account-content-shortcuts" aria-label="Manage your content"><a href="#procedures/contributions"><AppIcon name="pen"/><strong>My writing</strong><span>Drafts, submissions and feedback</span></a><a href="#procedures/saved"><AppIcon name="bookmark"/><strong>Saved for prep</strong><span>Your reading list</span></a><a href="#procedures/notifications?preferences=1"><AppIcon name="bell"/><strong>Notification preferences</strong><span>Updates and companies you follow</span></a></nav>
    {admin&&<a className="portal-link" href="#admin">Admin workspace →</a>}
  </PortalShell>;
}
