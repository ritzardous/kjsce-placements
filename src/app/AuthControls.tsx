import { ActionMenu } from '../ui/ActionMenu';
import { NotificationBell } from '../notifications/NotificationBell';
import { GlobalSearch } from '../search/GlobalSearch';
import { AdminReviewLink } from '../admin/AdminReviewLink';
import { useAuth } from '../lib/auth';
import { AppIcon } from '../ui/AppIcon';
import { ThemeControl } from '../ui/ThemeControl';
import { ProfileAvatar } from '../ui/ProfileAvatar';
const destinations = [
  ['My account', '#account'],
  ['My contributions', '#procedures/contributions'],
  ['Saved for prep', '#procedures/saved'],
  ['Notification preferences', '#procedures/notifications?preferences=1'],
];
export default function AuthControls() {
  const { user, logout, busy } = useAuth();
  return <div className="auth-controls"><GlobalSearch/><NotificationBell/><ThemeControl/>
    <ActionMenu label="Account" className="account-menu" trigger={<ProfileAvatar user={user} compact/>}>
      <div className="account-panel-identity"><ProfileAvatar user={user}/><div><strong>{user?.displayName || 'Your account'}</strong><span>{user?.email || 'Signed in'}</span></div></div>
      <nav aria-label="Your account">{destinations.map(([label,href])=><a key={href} href={href} aria-current={location.hash.split('?')[0]===href.split('?')[0]?'page':undefined}>{label}</a>)}<AdminReviewLink/></nav>
      <button className="auth-button logout-button" data-keep-open aria-busy={busy} disabled={busy} onClick={()=>void logout()}><AppIcon name="logout"/><span>{busy?'Logging out…':'Log out'}</span></button>
    </ActionMenu>
  </div>;
}
