// Vercel serverless endpoint. Groq's key remains on the server.
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'openai/gpt-oss-20b';

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Use POST for chat.' }); }
  if (!process.env.GROQ_API_KEY) return res.status(500).json({ error: 'Server is missing GROQ_API_KEY.' });
  const { messages, systemPrompt = 'study buddy', temperature = 0.7, maxTokens = 1024 } = req.body || {};
  if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: 'Send a non-empty messages array.' });
  const safeMessages = messages.slice(-40).filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string').map(item => ({ role: item.role, content: item.content.slice(0, 12000) }));
  if (!safeMessages.length || safeMessages[safeMessages.length - 1].role !== 'user') return res.status(400).json({ error: 'The last message must be from the user.' });
  let upstream;
  try {
    upstream = await fetch(GROQ_URL, { method: 'POST', headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, messages: [{ role: 'system', content: String(systemPrompt).slice(0, 2000) }, ...safeMessages], temperature: Math.min(2, Math.max(0, Number(temperature) || 0)), max_tokens: Math.min(8192, Math.max(64, Number(maxTokens) || 1024)), stream: true }) });
  } catch { return res.status(502).json({ error: 'Could not connect to Groq. Check the server network.' }); }
  if (!upstream.ok) {
    const body = await upstream.text();
    const status = upstream.status === 429 ? 429 : upstream.status === 401 || upstream.status === 403 ? upstream.status : 502;
    return res.status(status).json({ error: upstream.status === 429 ? 'Groq rate limit reached. Wait a moment and try again.' : `Groq request failed (${upstream.status}): ${body.slice(0, 300)}` });
  }
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  const reader = upstream.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n'); buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim(); if (!data || data === '[DONE]') continue;
        try { const chunk = JSON.parse(data); const text = chunk.choices?.[0]?.delta?.content; if (text) res.write(`data: ${JSON.stringify({ text })}\n\n`); } catch { /* Ignore malformed provider events. */ }
      }
    }
    res.write('data: [DONE]\n\n'); res.end();
  } catch { res.end(); }
};
