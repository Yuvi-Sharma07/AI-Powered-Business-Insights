import { useState } from 'react';
import { DEMO_ONLY, apiUrl, readErrorDetail } from '../lib/api';
import { sampleAnswer } from '../data/sampleData';

const INTRO = { role: 'system', intro: true, content: 'Ask about revenue, products, regions or orders. For example:' };

// Ask AI conversation: sends questions to the text-to-SQL endpoint, or answers
// from sample data when the backend is offline.
export function useChat(isOnline) {
  const [messages, setMessages] = useState([INTRO]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);

  const send = async (event) => {
    event?.preventDefault();
    const question = input.trim();
    if (!question || pending) return;

    setInput('');
    setPending(true);
    setMessages((prev) => [...prev, { role: 'user', content: question }]);

    try {
      if (DEMO_ONLY || !isOnline) throw new Error('offline');
      const response = await fetch(apiUrl('/api/analytics/text-to-sql'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      if (!response.ok) {
        throw new Error(await readErrorDetail(response, 'Failed to process natural language query.'));
      }
      const data = await response.json();
      setMessages((prev) => [
        ...prev,
        {
          role: 'system',
          content: data.insight || 'Query completed successfully.',
          sql: data.sql,
          results: data.results,
          columns: data.column_names,
          truncated: data.truncated,
        },
      ]);
      setPending(false);
    } catch (err) {
      if (!isOnline) {
        // Short pause so the sample answer reads like a reply
        setTimeout(() => {
          setMessages((prev) => [...prev, { role: 'system', ...sampleAnswer(question) }]);
          setPending(false);
        }, 600);
        return;
      }
      console.error(err);
      setMessages((prev) => [...prev, { role: 'system', content: err.message, error: true }]);
      setPending(false);
    }
  };

  return { messages, input, setInput, pending, send };
}
