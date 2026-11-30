// ============================================================
//  Umingle Auto Filter — Background Service Worker
//  Handles LLM API requests to avoid page CORS restrictions.
// ============================================================

const API_URL = 'https://chatgpt-proxy-chi-five.vercel.app/v1/chat/completions';

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'CHAT_AI') return false;

  (async () => {
    try {
      const resp = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'auto',
          stream: false,
          messages: msg.messages,
        }),
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        sendResponse({ ok: false, error: `HTTP ${resp.status}: ${errText}` });
        return;
      }

      const data = await resp.json();
      const reply = data?.choices?.[0]?.message?.content?.trim() || '';
      sendResponse({ ok: true, reply });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();

  return true; // keep message channel open for async response
});
