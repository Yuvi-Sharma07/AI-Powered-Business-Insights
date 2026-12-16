import { useEffect, useRef } from 'react';
import { Send } from 'lucide-react';
import ResultSlip from '../components/ResultSlip';
import { SUGGESTIONS } from '../data/sampleData';

export default function AskAiPage({ chat }) {
  const { messages, input, setInput, pending, send } = chat;
  const logRef = useRef(null);
  const inputRef = useRef(null);

  // Keep the newest answer in view
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, pending]);

  return (
    <section className="card chat">
      <div className="chat-log" ref={logRef}>
        {messages.map((msg, index) =>
          msg.role === 'user' ? (
            <div key={index} className="msg user">
              {msg.content}
            </div>
          ) : (
            <div key={index} className="msg">
              <span className="msg-author">Pulse</span>
              <div className={`msg-text ${msg.error ? 'error' : ''}`}>{msg.content}</div>

              {msg.intro && (
                <div className="suggestions">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="suggestion"
                      onClick={() => {
                        setInput(s);
                        inputRef.current?.focus();
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}

              <ResultSlip sql={msg.sql} results={msg.results} columns={msg.columns} truncated={msg.truncated} />
            </div>
          )
        )}

        {pending && (
          <div className="msg">
            <span className="msg-author">Pulse</span>
            <div className="thinking">
              <div className="spinner" />
              Writing and running the query
            </div>
          </div>
        )}
      </div>

      <form className="composer" onSubmit={send}>
        <input
          ref={inputRef}
          type="text"
          className="input"
          placeholder="Ask a question about your sales"
          aria-label="Question"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={pending}
        />
        <button type="submit" className="button primary icon-only" aria-label="Send" disabled={!input.trim() || pending}>
          <Send strokeWidth={1.5} />
        </button>
      </form>
    </section>
  );
}
