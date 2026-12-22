import { CHANGELOG, type ChangeKind } from '../../config/changelog';
import { GUILD } from '../../config/guild';
import { useApp } from '../state';
import { Card } from '../components/ui';

const TONE: Record<ChangeKind, string> = { New: 'good', Improved: 'info', Fixed: 'warn' };
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: GUILD.timeZone });

/** The changelog. Raiders see only the lines that are about screens they have. */
export function ChangesPage() {
  const { officer } = useApp();
  const days = CHANGELOG.map(d => ({ ...d, changes: d.changes.filter(c => officer || !c.officer) })).filter(d => d.changes.length);
  return (
    <div className="stack">
      <Card title="What's new" sub="Fixes and changes to the analyser, newest first. Refresh the page to make sure you have the latest version.">
        {days.map(d => (
          <section key={d.date} className="changes-day">
            <h3>{day(d.date)}</h3>
            <ul className="changes">
              {d.changes.map((c, i) => (
                <li key={i}><span className={`change-kind ${TONE[c.kind]}`}>{c.kind}</span><span>{c.text}{officer && c.officer && <span className="muted small"> · officers only</span>}</span></li>
              ))}
            </ul>
          </section>
        ))}
      </Card>
    </div>
  );
}
