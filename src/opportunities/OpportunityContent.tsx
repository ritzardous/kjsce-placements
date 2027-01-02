import type { OpportunityDetail } from '../../shared/opportunities';
import { AppIcon } from '../ui/AppIcon';

export function OpportunityContent({ description, requirements, graduationYears }: Pick<OpportunityDetail, 'description' | 'requirements' | 'graduationYears'>) {
  const paragraphs = description?.trim().split(/\n\s*\n/) ?? [];
  const eligible = graduationYears.length > 0 || Boolean(requirements?.length);
  if (!paragraphs.length && !eligible) return null;

  return <div className="opportunity-content">
    {paragraphs.length > 0 && <section className="opportunity-panel opportunity-about">
      <h2><AppIcon name="briefcase" />About the role</h2>
      {paragraphs.map((paragraph, index) => {
        const [heading, ...lines] = paragraph.split('\n');
        const bullets = lines.length > 0 && lines.every(line => /^\s*[-•*]\s+/.test(line));
        return bullets ? <div key={index}>
          <h3>{heading}</h3>
          <ul>{lines.map((line, i) => <li key={i}>{line.replace(/^\s*[-•*]\s+/, '')}</li>)}</ul>
        </div> : <p key={index} className="opportunity-description">{paragraph}</p>;
      })}
    </section>}
    {eligible && <section className="opportunity-panel opportunity-eligibility">
      <h2><AppIcon name="check" />Requirements &amp; eligibility</h2>
      {graduationYears.length > 0 && <p className="opportunity-batches">Graduating batches: {graduationYears.join(', ')}</p>}
      {Boolean(requirements?.length) && <ul>{requirements?.map((item, index) => <li key={index}>{item}</li>)}</ul>}
    </section>}
  </div>;
}
