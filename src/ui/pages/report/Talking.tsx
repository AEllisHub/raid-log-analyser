import { useState } from 'react';
import type { Insight, TalkingPoint } from '../../../analysis/talking';
import type { Analysis } from '../../../analysis/types';
import { Card, TeamTag, Tone, Who } from '../../components/ui';
import { teamIndex, useDerived } from '../../derive';
import { copyText } from '../../image';

export function InsightList({ items }: { items: Insight[] }) {
  return (
    <div>
      {items.map((i, n) => (
        <div className="insight" key={n}>
          <div className="area">{i.area}</div>
          <div><Tone tone={i.tone} /> {i.fact}{i.next && <div className="next">→ {i.next}</div>}</div>
        </div>
      ))}
    </div>
  );
}

export const insightText = (name: string, items: Insight[]) => [
  `${name}: notes from the logs`,
  ...items.filter(i => i.tone === 'good').map(i => `✓ ${i.fact}`),
  ...items.filter(i => i.tone !== 'good').map(i => `${i.tone === 'improve' ? '•' : '·'} ${i.fact}${i.next ? ` ${i.next}` : ''}`),
].join('\n');

const TYPES = ['Shout out', 'Conversation', 'Watch next week', 'On track'] as const;

export function TalkingTab({ a, openPlayer }: { a: Analysis; openPlayer: (k: string) => void }) {
  const d = useDerived(a);
  const [team, setTeam] = useState('All');
  const [copied, setCopied] = useState('');
  const teams = ['All', ...new Set(a.players.map(p => p.team))];
  const pts = d.points.filter(p => team === 'All' || p.team === team);
  const copy = async (p: TalkingPoint) => { if (await copyText(insightText(p.member, p.insights))) { setCopied(p.key); setTimeout(() => setCopied(''), 1500); } };
  const raidTeams = [...new Set(d.raid.map(r => r.team))].filter(t => team === 'All' || t === team);
  return (
    <div className="stack">
      <div className="row">
        <span className="muted">Team:</span>
        {teams.map(t => <button key={t} className={`btn small ${team === t ? 'primary' : ''}`} onClick={() => setTeam(t)}>{t}</button>)}
        <span className="muted small grow" style={{ textAlign: 'right' }}>Points are factual and neutral, so they can be quoted. Context first: curse, interrupt or main-tank healer duties lower raw numbers.</span>
      </div>
      <Card title="Raid-wide" fold="talking:raid-wide" sub="For the whole team: what went well and what to work on.">
        <div className="grid two">
          {raidTeams.map(t => (
            <div key={t}>
              <h3 style={{ marginBottom: 6 }}><TeamTag team={t} index={teamIndex(a, t)} /></h3>
              {d.raid.filter(r => r.team === t).map((r, i) => (
                <div className="insight" key={i}><div className="area">{r.area}</div><div><Tone tone={r.tone} /> {r.fact}{r.next && <div className="next">→ {r.next}</div>}</div></div>
              ))}
            </div>
          ))}
        </div>
      </Card>
      {TYPES.map(type => {
        const list = pts.filter(p => p.type === type);
        if (!list.length) return null;
        return (
          <Card key={type} fold={`talking:${type.toLowerCase()}`} title={`${type} (${list.length})`} sub={type === 'Shout out' ? 'Strong nights worth calling out.' : type === 'Conversation' ? 'The clearest things to work on, most important first.' : type === 'Watch next week' ? 'Smaller points: check again next raid.' : 'Nothing stood out.'}>
            <div className="grid two">
              {list.map(p => {
                const s = a.players.find(x => x.key === p.key)!;
                const show = type === 'Shout out' ? p.insights.filter(i => i.tone === 'good').slice(0, 4) : type === 'On track' ? p.insights.slice(0, 3) : p.insights.filter(i => i.tone !== 'good').slice(0, 4);
                return (
                  <div key={p.key} className="card" style={{ background: 'var(--panel2)' }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <Who member={p.member} player={p.player} cls={s.cls} spec={s.spec} sub={`${p.team} · ${s.role}`} onClick={() => openPlayer(p.key)} />
                      <span className="row no-print" style={{ gap: 6 }}>
                        <button className="btn small" onClick={() => copy(p)}>{copied === p.key ? 'Copied' : 'Copy'}</button>
                        <button className="btn small" onClick={() => openPlayer(p.key)}>Report card</button>
                      </span>
                    </div>
                    <InsightList items={show} />
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
