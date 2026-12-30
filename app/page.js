'use client';

import { useEffect, useRef, useState } from 'react';

export default function Home() {
  const [server, setServer] = useState('');
  const [sent, setSent] = useState(null);
  const [events, setEvents] = useState([]);
  const [busy, setBusy] = useState(false);

  const observed = useRef(null);
  const [result, setResult] = useState(null);

  function key(event) {
    return event.instance + ':' + event.sequence;
  }

  async function test() {
    setBusy(true);
    setResult({ status: 'Sending 100 requests…' });
    // SSE can arrive before the matching HTTP receipt.
    const seen = new Set();
    observed.current = seen;
    const responses = await Promise.allSettled(Array.from({ length: 100 }, async () => {
      const response = await fetch('/api/events', {
        method: 'POST',
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw Error();
      return response.json();
    }));
    const receipts = responses.filter(r => r.status === 'fulfilled').map(r => r.value);
    const counts = {};
    for (const { instance } of receipts) counts[instance] = (counts[instance] || 0) + 1;
    setResult({ status: 'Waiting 3 seconds for delivery…' });
    await new Promise(resolve => setTimeout(resolve, 3000));
    observed.current = null;
    const received = receipts.filter(event => seen.has(key(event))).length;
    setResult({ counts, received, total: receipts.length });
    setBusy(false);
  }

  useEffect(() => {
    const source = new EventSource('/api/events');
    source.onmessage = ({ data }) => {
      const event = JSON.parse(data);
      setServer(event.instance);
      if (event.sequence) observed.current?.add(key(event));
      if (event.sequence) setEvents(rows => [event, ...rows].slice(0, 20));
    };
    source.onerror = () => setServer('');
    return () => source.close();
  }, []);

  async function emit() {
    setBusy(true);
    try {
      const response = await fetch('/api/events', { method: 'POST' });
      if (!response.ok) throw Error();
      const event = await response.json();
      setSent(`#${event.sequence} on ${event.instance} · ${event.listeners} local listener(s)`);
    } catch {
      setSent('Send failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <main>
    <small>NODE.JS / EVENTEMITTER</small>
    <h1>Pulse lab</h1>
    <p>Open this page in two tabs. Only tabs connected to the emitting instance receive its pulse.</p>
    <section>
      <code>{server ? '● Listening on ' + server : 'Connecting…'}</code>
      <button disabled={busy || !server} onClick={emit}>Emit pulse ↗</button>
      <div aria-live="polite">{sent || 'No pulses sent from this tab.'}</div>
    </section>
    <h2>Stress test</h2>
    <p>Send 100 requests at once. This tab checks delivery for each successful response.</p>
    <button disabled={busy || !server} onClick={test}>Run 100 requests</button>
    <div aria-live="polite">
      {result?.status}
      {result?.counts && <>
        <article><strong>Delivery</strong><b>{result.total ? (100 * result.received / result.total).toFixed(1) + '%' : 'N/A'}</b></article>
        <article>Received / missed <b>{result.received} / {result.total - result.received}</b></article>
        <article>Failed requests <b>{100 - result.total}</b></article>
        <h3>Instances ({Object.keys(result.counts).length})</h3>
        {Object.entries(result.counts).map(([id, count]) =>
          <article key={id}><code>{id}</code>{count} requests</article>
        )}
      </>}
    </div>
    <h2>Latest pulses · all tabs</h2>
    {events.length === 0 && <p>Waiting for the first pulse…</p>}
    {events.map(e => <article key={e.instance + ':' + e.sequence}>
      <b>#{e.sequence}</b><code>{e.instance}</code>
      <time>{new Date(e.time).toLocaleTimeString()}</time>
    </article>)}
  </main>;
}
