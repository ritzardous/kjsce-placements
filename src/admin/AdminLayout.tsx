import {type ReactNode} from 'react';
import {PortalShell} from '../app/Portal';
import {useAuth} from '../lib/auth';
import '../styles/admin.css';
export const adminSections=[['Overview','#admin'],['Moderation','#admin/procedures'],['Hiring','#admin/hiring'],['Opportunities','#admin/opportunities'],['Users','#admin/users'],['Data','#admin/data'],['Analytics','#admin/analytics'],['Operations','#admin/operations']] as const;
const descriptions: Record<string, string> = {
  Overview: 'Check the review queue, open reports and batch publications.',
  Moderation: 'Review submissions for publication or resolve reader reports.',
  Users: 'Find an account to check its activity and manage access.',
  Analytics: 'Compare daily activity and see which companies have published experiences.',
  Operations: 'Administration · placd',
};
export function AdminLayout({active,children}:{active:string;children:ReactNode}) {
  const {admin}=useAuth();
  return <PortalShell active="admin"><div className="admin-workspace procedure-ui"><nav className="workspace-breadcrumb" aria-label="Breadcrumb"><a href="#home">Home</a><span>/</span>{active==='Overview'?<span aria-current="page">Administration</span>:<><a href="#admin">Administration</a><span>/</span><span aria-current="page">{active}</span></>}</nav><a className="back-link" href="#home">← Back to application</a><header className="workspace-page-header"><div><h1>{active==='Overview'?'Administration':active}</h1><p>{descriptions[active] ?? 'Administration · placd'}</p></div></header>{admin?<><nav className="admin-navigation" aria-label="Administration">{adminSections.map(([label,href])=><a key={href} href={href} aria-current={label===active?'page':undefined}>{label}</a>)}</nav>{children}</>:<p role="alert">Admin access is required. Contact the app owner if you need access.</p>}</div></PortalShell>;
}
