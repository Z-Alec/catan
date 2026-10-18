import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage } from '@hexlands/engine';
import { PlayerName, type People } from './people';

const MAX_CHAT_LENGTH = 300;

export function Chat({
  messages,
  people,
  onSend,
}: {
  messages: ChatMessage[];
  people: People;
  onSend: (text: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft('');
  };

  return (
    <section className="panel chat">
      <header className="panel-title">Chat</header>
      <div className="chat-list" ref={listRef}>
        {messages.length === 0 && <p className="empty">Say hi to the table.</p>}
        {messages.map((m, i) => (
          <p key={`${m.at}-${i}`} className="chat-line">
            <PlayerName id={m.from} people={people} />
            <span className="chat-text">{m.text}</span>
          </p>
        ))}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input
          value={draft}
          maxLength={MAX_CHAT_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Message…"
          aria-label="Chat message"
        />
      </form>
    </section>
  );
}
