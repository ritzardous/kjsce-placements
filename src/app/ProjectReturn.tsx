import { AppIcon } from '../ui/AppIcon';

export function ProjectReturn({ signedIn }: { signedIn: boolean }) {
  return <a className="note-return" href={signedIn ? '#home' : '#landing'}>
    <AppIcon name="back" />Back to Placement Stats
  </a>;
}
