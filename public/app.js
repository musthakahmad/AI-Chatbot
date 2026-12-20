// The same UI talks to /api/chat on Vercel and /chat in Docker.
const API_URL = location.pathname.startsWith('/docker') || location.port === '8000' ? '/chat' : '/api/chat';
const elements = {
  form: document.querySelector('#chat-form'), input: document.querySelector('#message-input'),
  send: document.querySelector('#send-button'), messages: document.querySelector('#messages'),
  welcome: document.querySelector('#welcome'), status: document.querySelector('#status'),
  home: document.querySelector('#home-view'), conversation: document.querySelector('#conversation-view'),
  backHome: document.querySelector('#back-home'),
  sidebar: document.querySelector('#sidebar'), sidebarBackdrop: document.querySelector('#sidebar-backdrop'),
  dialog: document.querySelector('#settings-dialog'), prompt: document.querySelector('#system-prompt'),
  renameDialog: document.querySelector('#rename-dialog'), renameForm: document.querySelector('#rename-form'), renameInput: document.querySelector('#rename-input'),
  temperature: document.querySelector('#temperature'), temperatureValue: document.querySelector('#temperature-value'),
  maxTokens: document.querySelector('#max-tokens')
};
const defaults = { systemPrompt: 'You are Zuno, a helpful and conversational assistant. Answer naturally in concise paragraphs. Do not use bullet points, numbered lists, headings, or tables unless the user explicitly asks for them. Give a short answer by default and more detail when requested.', temperature: 0.7, maxTokens: 1024 };
let settings = readJSON('chatbot-settings', defaults);
// Replace the original generic prompt with the new concise default for existing installs.
if (settings.systemPrompt === 'study buddy' || settings.systemPrompt?.startsWith('You are a helpful, conversational study buddy.') || settings.systemPrompt?.startsWith('You are a helpful assistant. Answer in 1–3 short sentences') || settings.systemPrompt?.startsWith('You are a helpful assistant. Keep answers short and conversational.') || settings.systemPrompt?.startsWith('You are Zuno, a helpful and conversational assistant.')) {
  settings.systemPrompt = defaults.systemPrompt;
  localStorage.setItem('chatbot-settings', JSON.stringify(settings));
}
let conversations = readJSON('chatbot-conversations', []);
const oldHistory = readJSON('chatbot-history', []);
// Move chats created by the older single-conversation version into the sidebar.
if (!conversations.some(item => item.messages?.some(message => message.role === 'user')) && oldHistory.some(item => item.role === 'user')) {
  conversations.unshift({ id: crypto.randomUUID(), title: oldHistory.find(item => item.role === 'user')?.content || 'Previous chat', messages: oldHistory });
  localStorage.setItem('chatbot-conversations', JSON.stringify(conversations));
}
let activeId = null;
let history = [];
let busy = false;

function readJSON(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function saveHistory() {
  if (!activeId) return;
  const conversation = conversations.find(item => item.id === activeId);
  if (conversation) {
    conversation.messages = history;
    if (!conversation.customTitle) conversation.title = history.find(item => item.role === 'user')?.content || 'New chat';
  }
  localStorage.setItem('chatbot-conversations', JSON.stringify(conversations));
  localStorage.setItem('chatbot-history', JSON.stringify(history));
  renderRecent();
}
function showHome() {
  if (busy) return;
  elements.home.hidden = false; elements.conversation.hidden = true; elements.form.hidden = true;
  elements.backHome.hidden = true;
  activeId = null; history = []; closeSidebar(); renderRecent();
}
function openConversation(id) {
  if (busy) return;
  const conversation = conversations.find(item => item.id === id);
  if (!conversation) return;
  activeId = id; history = conversation.messages;
  elements.messages.replaceChildren(); elements.welcome.hidden = true;
  elements.home.hidden = true; elements.conversation.hidden = false; elements.form.hidden = false;
  elements.backHome.hidden = false;
  closeSidebar(); renderRecent(); renderSavedHistory();
  if (!matchMedia('(max-width: 700px)').matches) elements.input.focus({ preventScroll: true });
}
function startNewChat() {
  if (busy) return;
  const conversation = { id: crypto.randomUUID(), title: 'New chat', messages: [] };
  conversations.unshift(conversation); activeId = conversation.id; history = [];
  localStorage.setItem('chatbot-conversations', JSON.stringify(conversations));
  elements.messages.replaceChildren(); elements.welcome.hidden = true;
  elements.home.hidden = true; elements.conversation.hidden = false; elements.form.hidden = false;
  elements.backHome.hidden = false;
  closeSidebar(); renderRecent(); elements.input.value = ''; elements.input.placeholder = 'Message Zuno...'; elements.input.focus({ preventScroll: true });
}
function scrollToBottom() {
  // Scroll only the conversation so the input stays in place.
  elements.conversation.scrollTop = elements.conversation.scrollHeight;
}

// Mobile keyboards can resize the visual viewport independently of the page.
function fitMobileViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const mobile = matchMedia('(max-width: 700px)').matches;
  document.documentElement.style.setProperty('--visual-height', mobile && viewport.scale === 1 ? `${viewport.height}px` : '100dvh');
  document.documentElement.style.setProperty('--visual-top', mobile && viewport.scale === 1 ? `${viewport.offsetTop}px` : '0px');
}
window.visualViewport?.addEventListener('resize', fitMobileViewport);
window.visualViewport?.addEventListener('scroll', fitMobileViewport);
window.addEventListener('resize', fitMobileViewport);
fitMobileViewport();
function addMessage(role, text, { error = false } = {}) {
  elements.welcome.hidden = true;
  const row = document.createElement('article'); row.className = `message ${role}${error ? ' error' : ''}`;
  const avatar = document.createElement('div'); avatar.className = 'avatar'; avatar.textContent = role === 'user' ? 'Y' : '✦';
  const bubble = document.createElement('div'); bubble.className = 'bubble';
  if (role === 'bot' && !error) bubble.innerHTML = renderMarkdown(text); else bubble.textContent = text;
  row.append(avatar, bubble);
  if (role === 'bot' && !error) {
    const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'copy-button'; copy.textContent = 'Copy'; copy.setAttribute('aria-label', 'Copy response');
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(bubble.innerText); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1400); }
      catch { copy.textContent = 'Select text to copy'; setTimeout(() => { copy.textContent = 'Copy'; }, 1800); }
    });
    row.append(copy);
  }
  elements.messages.append(row); scrollToBottom(); return bubble;
}
// Render the common Markdown produced by chat models, escaping HTML first for safety.
function renderMarkdown(markdown) {
  const escapeHTML = value => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const inline = value => escapeHTML(value)
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const lines = String(markdown).replace(/\r/g, '').split('\n');
  const blocks = []; let paragraph = []; let list = null; let code = null; let table = [];
  const flushParagraph = () => { if (paragraph.length) { blocks.push(`<p>${inline(paragraph.join(' '))}</p>`); paragraph = []; } };
  const flushList = () => { if (list) { blocks.push(`<${list.kind}>${list.items.map(item => `<li>${inline(item)}</li>`).join('')}</${list.kind}>`); list = null; } };
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.filter(line => !/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)).map(line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim()));
    if (rows.length) blocks.push(`<div class="table-wrap"><table><thead><tr>${rows[0].map(cell => `<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(row => `<tr>${rows[0].map((_, i) => `<td>${inline(row[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    table = [];
  };
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushParagraph(); flushList(); flushTable();
      if (code === null) code = []; else { blocks.push(`<pre><code>${escapeHTML(code.join('\n'))}</code></pre>`); code = null; }
      continue;
    }
    if (code !== null) { code.push(line); continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) { flushParagraph(); flushList(); table.push(line); continue; }
    flushTable();
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (heading) { flushParagraph(); flushList(); const level = heading[1].length; blocks.push(`<h${level}>${inline(heading[2])}</h${level}>`); continue; }
    const item = line.match(/^\s*(?:[-*+]\s+|\d+[.)]\s+)(.+)$/);
    if (item) {
      flushParagraph(); const kind = /^\s*\d/.test(line) ? 'ol' : 'ul';
      if (list && list.kind !== kind) flushList();
      if (!list) list = { kind, items: [] }; list.items.push(item[1]); continue;
    }
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) { flushParagraph(); flushList(); blocks.push('<hr>'); continue; }
    if (!line.trim()) { flushParagraph(); flushList(); continue; }
    flushList(); paragraph.push(line.trim());
  }
  flushParagraph(); flushList(); flushTable();
  if (code !== null) blocks.push(`<pre><code>${escapeHTML(code.join('\n'))}</code></pre>`);
  return blocks.join('');
}
function showTyping() {
  elements.welcome.hidden = true;
  const row = document.createElement('article'); row.className = 'message'; row.id = 'typing-indicator';
  const avatar = document.createElement('div'); avatar.className = 'avatar'; avatar.textContent = '✦';
  const bubble = document.createElement('div'); bubble.className = 'bubble typing'; bubble.innerHTML = '<i></i><i></i><i></i>';
  row.append(avatar, bubble); elements.messages.append(row); scrollToBottom(); return row;
}
function renderSavedHistory() { for (const item of history) addMessage(item.role === 'user' ? 'user' : 'bot', item.content); }
showHome();
function renderRecent() {
  const container = document.querySelector('#sidebar-recent-list');
  if (!container) return;
  const prompts = conversations.filter(item => item.messages?.some(message => message.role === 'user')).slice(0, 30);
  container.replaceChildren();
  for (const item of prompts) {
    const row = document.createElement('div'); row.className = `sidebar-chat-row${item.id === activeId ? ' active' : ''}`;
    const open = document.createElement('button'); open.type = 'button'; open.className = 'sidebar-chat';
    open.textContent = item.title; open.title = item.title; open.addEventListener('click', () => openConversation(item.id));
    const more = document.createElement('button'); more.type = 'button'; more.className = 'sidebar-chat-more'; more.textContent = '⋯';
    more.setAttribute('aria-label', `Options for ${item.title}`); more.title = 'Chat options';
    const menu = document.createElement('div'); menu.className = 'sidebar-chat-menu';
    const rename = document.createElement('button'); rename.type = 'button'; rename.textContent = 'Rename';
    rename.addEventListener('click', () => { document.querySelectorAll('.sidebar-chat-menu.open').forEach(node => node.classList.remove('open')); renameChat(item.id); });
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'delete-chat-action'; remove.textContent = 'Delete';
    remove.addEventListener('click', () => deleteChat(item.id));
    menu.append(rename, remove);
    more.addEventListener('click', event => { event.stopPropagation(); const wasOpen = menu.classList.contains('open'); document.querySelectorAll('.sidebar-chat-menu.open').forEach(node => node.classList.remove('open')); if (!wasOpen) menu.classList.add('open'); });
    row.append(open, more, menu); container.append(row);
  }
  if (!prompts.length) {
    const empty = document.createElement('p'); empty.className = 'sidebar-empty'; empty.textContent = 'Your conversations will appear here.'; container.append(empty);
  }
}
renderRecent();

async function sendMessage(rawText) {
  const content = rawText.trim(); if (!content || busy) return;
  const mobile = matchMedia('(max-width: 700px)').matches;
  if (mobile) elements.input.blur();
  if (!activeId) startNewChat();
  // Answer simple local time questions using the device clock.
  if (/^(?:(?:what(?:'s| is)|tell me|show me)\s+)?(?:the\s+)?(?:current\s+|local\s+)?time(?:\s+(?:now|right now|is it))?[?!.\s]*$/i.test(content) || /^what time is it(?:\s+(?:now|right now))?[?!.\s]*$/i.test(content)) {
    elements.input.value = ''; resizeInput();
    const reply = `It is ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} on your device.`;
    addMessage('user', content); addMessage('bot', reply);
    history.push({ role: 'user', content }, { role: 'assistant', content: reply }); saveHistory(); return;
  }
  busy = true; elements.send.disabled = true; elements.status.textContent = '';
  elements.input.value = ''; resizeInput();
  addMessage('user', content); history.push({ role: 'user', content }); saveHistory(); renderRecent();
  const typing = showTyping(); let reply = '';
  try {
    const response = await fetch(API_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history, systemPrompt: `${settings.systemPrompt}\nDevice date and time at request: ${new Date().toLocaleString()} (${Intl.DateTimeFormat().resolvedOptions().timeZone}). Use this for current local time and date questions.`, temperature: Number(settings.temperature), maxTokens: Number(settings.maxTokens) })
    });
    if (!response.ok) {
      let detail = `Request failed (${response.status}).`;
      try { const data = await response.json(); detail = data.error || (typeof data.detail === 'string' ? data.detail : '') || detail; } catch {}
      if (response.status === 429) detail = 'Rate limit reached. Please wait a moment and try again.';
      if (response.status === 401 || response.status === 403) detail = 'Groq rejected the API key. Check GROQ_API_KEY on the server.';
      throw new Error(detail);
    }
    if (!response.body) throw new Error('This browser cannot read streamed responses. Try a recent browser.');
    typing.remove(); const bubble = addMessage('bot', '');
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n'); buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim(); if (!data || data === '[DONE]') continue;
        try { const event = JSON.parse(data); if (event.error) throw new Error(event.error); if (event.text) { reply += event.text; bubble.innerHTML = renderMarkdown(reply); scrollToBottom(); } } catch (error) { if (error instanceof SyntaxError) continue; throw error; }
      }
    }
    if (!reply) { bubble.textContent = 'I did not receive a response. Please try again.'; throw new Error('Empty response from Groq.'); }
    history.push({ role: 'assistant', content: reply }); saveHistory(); renderRecent();
  } catch (error) {
    typing.remove();
    // Remove the unanswered user item so the next request has a clean turn.
    history.pop(); saveHistory();
    // Remove a partially streamed answer if the connection drops midway.
    const partial = elements.messages.querySelector('.message.bot:last-child'); if (partial) partial.remove();
    addMessage('bot', error instanceof TypeError ? 'Could not connect. Check your internet connection and try again.' : error.message || 'Please try again.', { error: true });
  } finally {
    busy = false; elements.send.disabled = false;
    if (!mobile) elements.input.focus({ preventScroll: true });
  }
}
function resizeInput() { elements.input.style.height = 'auto'; elements.input.style.height = `${Math.min(elements.input.scrollHeight, 150)}px`; }
elements.form.addEventListener('submit', event => { event.preventDefault(); sendMessage(elements.input.value); });
elements.input.addEventListener('input', resizeInput);
elements.input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); elements.form.requestSubmit(); } });
document.querySelectorAll('.suggestion').forEach(button => button.addEventListener('click', () => {
  if (button.classList.contains('suggestion-lavender')) {
    startNewChat();
    const clarification = 'Sure—which topic would you like me to explain?';
    addMessage('bot', clarification);
    history.push({ role: 'assistant', content: clarification });
    saveHistory();
    elements.input.placeholder = 'Type a topic, like photosynthesis...';
    elements.input.focus();
    return;
  }
  if (button.classList.contains('suggestion-primary')) {
    startNewChat();
    elements.input.value = '';
    elements.input.placeholder = 'What would you like to talk about?';
    elements.input.focus();
    return;
  }
  if (button.classList.contains('suggestion-pink')) {
    startNewChat();
    elements.input.value = '';
    elements.input.placeholder = 'What would you like to study?';
    elements.input.focus();
    return;
  }
  elements.input.value = button.textContent; elements.form.requestSubmit();
}));
document.querySelector('#new-chat').addEventListener('click', startNewChat);
document.querySelector('#sidebar-new-chat').addEventListener('click', startNewChat);
function openSidebar() { elements.sidebar.classList.add('open'); elements.sidebarBackdrop.classList.add('visible'); }
function closeSidebar() { elements.sidebar.classList.remove('open'); elements.sidebarBackdrop.classList.remove('visible'); }
document.querySelector('#sidebar-toggle').addEventListener('click', openSidebar);
document.querySelector('#sidebar-close').addEventListener('click', closeSidebar);
elements.sidebarBackdrop.addEventListener('click', closeSidebar);
elements.backHome.addEventListener('click', showHome);
function renameChat(id) {
  const conversation = conversations.find(item => item.id === id); if (!conversation) return;
  elements.renameInput.value = conversation.title; elements.renameDialog.dataset.chatId = id; elements.renameDialog.showModal();
  elements.renameInput.focus(); elements.renameInput.select();
}
elements.renameForm.addEventListener('submit', event => {
  if (event.submitter?.id !== 'rename-save') return;
  event.preventDefault();
  const conversation = conversations.find(item => item.id === elements.renameDialog.dataset.chatId);
  const title = elements.renameInput.value.trim();
  if (conversation && title) { conversation.title = title; conversation.customTitle = true; localStorage.setItem('chatbot-conversations', JSON.stringify(conversations)); renderRecent(); }
  elements.renameDialog.close();
});
function deleteChat(id) {
  const conversation = conversations.find(item => item.id === id); if (!conversation) return;
  if (!window.confirm(`Delete “${conversation.title}”? This cannot be undone.`)) return;
  conversations = conversations.filter(item => item.id !== id);
  localStorage.setItem('chatbot-conversations', JSON.stringify(conversations));
  if (activeId === id) { localStorage.setItem('chatbot-history', '[]'); showHome(); } else renderRecent();
}
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSidebar(); });
let voiceRecognition = null;
const voiceButton = document.querySelector('#voice-button');
function resetVoiceButton() {
  voiceRecognition = null;
  voiceButton.setAttribute('aria-pressed', 'false');
  voiceButton.setAttribute('aria-label', 'Dictate a message');
  voiceButton.title = 'Dictate a message';
}
voiceButton.addEventListener('click', () => {
  if (voiceRecognition) { voiceRecognition.stop(); return; }
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!window.isSecureContext) { elements.status.textContent = 'Voice typing needs HTTPS or localhost.'; return; }
  if (!SpeechRecognition) { elements.status.textContent = 'Voice typing is unavailable in this browser. Try your keyboard’s microphone.'; return; }
  const recognition = new SpeechRecognition();
  voiceRecognition = recognition;
  recognition.lang = navigator.language || 'en-US';
  recognition.interimResults = false;
  recognition.onstart = () => {
    voiceButton.setAttribute('aria-pressed', 'true');
    voiceButton.setAttribute('aria-label', 'Stop dictation');
    voiceButton.title = 'Stop dictation';
    elements.status.textContent = 'Listening… Tap the microphone to stop.';
  };
  recognition.onresult = event => {
    const transcript = Array.from(event.results).slice(event.resultIndex).filter(result => result.isFinal).map(result => result[0].transcript).join(' ');
    elements.input.value = `${elements.input.value} ${transcript}`.trim(); resizeInput();
    elements.status.textContent = 'Voice text added. Tap send when ready.';
  };
  recognition.onerror = event => {
    const messages = {
      'not-allowed': 'Microphone permission was denied. Allow microphone access in your browser.',
      'audio-capture': 'No microphone was found. Check your device microphone.',
      'network': 'Voice recognition could not connect. Try again or use your keyboard microphone.',
      'no-speech': 'No speech was detected. Tap the microphone to try again.'
    };
    elements.status.textContent = messages[event.error] || 'Voice typing stopped. Please try again.';
  };
  recognition.onend = () => {
    resetVoiceButton();
    if (elements.status.textContent.startsWith('Listening…')) elements.status.textContent = '';
  };
  try { recognition.start(); }
  catch { resetVoiceButton(); elements.status.textContent = 'Could not start voice typing. Please try again.'; }
});
document.querySelector('#settings-open').addEventListener('click', () => { elements.prompt.value = settings.systemPrompt; elements.temperature.value = settings.temperature; elements.temperatureValue.textContent = Number(settings.temperature).toFixed(1); elements.maxTokens.value = settings.maxTokens; elements.dialog.showModal(); });
elements.temperature.addEventListener('input', () => { elements.temperatureValue.textContent = Number(elements.temperature.value).toFixed(1); });
document.querySelector('#save-settings').addEventListener('click', () => { settings = { systemPrompt: elements.prompt.value.trim() || defaults.systemPrompt, temperature: Number(elements.temperature.value), maxTokens: Math.min(8192, Math.max(64, Number(elements.maxTokens.value) || defaults.maxTokens)) }; localStorage.setItem('chatbot-settings', JSON.stringify(settings)); });
function applyTheme(theme) { document.body.classList.toggle('light', theme === 'light'); }
const savedTheme = localStorage.getItem('chatbot-theme'); applyTheme(savedTheme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
document.querySelector('#theme-toggle').addEventListener('click', () => { const next = document.body.classList.contains('light') ? 'dark' : 'light'; localStorage.setItem('chatbot-theme', next); applyTheme(next); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
