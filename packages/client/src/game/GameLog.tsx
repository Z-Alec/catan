import { useEffect, useMemo, useRef } from 'react';
import type { LogEntry } from '@hexlands/engine';
import { CardIcon } from '../ui/CardIcon';
import { PlayerName, type People } from '../ui/people';
import { describeEvent, type LogPart } from './describe';
import { bundleEntries } from './rules';

function Part({ part, people }: { part: LogPart; people: People }) {
  switch (part.kind) {
    case 'text':
      return <>{part.text}</>;
    case 'player':
      return <PlayerName id={part.id} people={people} />;
    case 'card':
      return <CardIcon card={part.card} size={18} />;
    case 'cards':
      return (
        <span className="log-cards">
          {bundleEntries(part.cards).map(([card, n]) => (
            <span key={card} className="log-card">
              {n > 1 && <b>{n}</b>}
              <CardIcon card={card} size={18} />
            </span>
          ))}
        </span>
      );
    case 'dice':
      return (
        <b className="log-roll">
          {part.roll.red + part.roll.yellow}
          <small>
            {' '}
            ({part.roll.red}+{part.roll.yellow})
          </small>
        </b>
      );
    default: {
      const _exhaustive: never = part;
      return _exhaustive;
    }
  }
}

export function GameLog({ log, people }: { log: LogEntry[]; people: People }) {
  const listRef = useRef<HTMLDivElement>(null);
  const lines = useMemo(
    () => log.flatMap((entry, i) => describeEvent(entry.event).map((line, j) => ({ key: `${i}.${j}`, ...line }))),
    [log],
  );

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  return (
    <section className="panel log">
      <header className="panel-title">Game log</header>
      <div className="log-list" ref={listRef}>
        {lines.map((line) => (
          <p key={line.key} className={`log-line tone-${line.tone}`}>
            {line.parts.map((part, i) => (
              <Part key={i} part={part} people={people} />
            ))}
          </p>
        ))}
      </div>
    </section>
  );
}
