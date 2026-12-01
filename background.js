// ============================================================
//  Insta AI DM Bot — Background Service Worker
//  Handles LLM API requests (ChatGPT proxy + optional Gemini Vision).
// ============================================================

const CHATGPT_PROXY_URL = 'https://chatgpt-proxy-chi-five.vercel.app/v1/chat/completions';

async function callChatGPTProxy(messages) {
  const resp = await fetch(CHATGPT_PROXY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'auto',
      stream: false,
      messages,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`HTTP ${resp.status}: ${errText}`);
  }

  const data = await resp.json();
  return data?.choices?.[0]?.message?.content?.trim() || '';
}

async function callGeminiVision(apiKey, systemPrompt, history, imageDataUrl) {
  const base64 = imageDataUrl.split(',')[1] || '';
  const mimeMatch = imageDataUrl.match(/^data:(image\/[^;]+);/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  const recentText = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Monisha'}: ${m.content}`)
    .join('\n');

  const prompt = `${systemPrompt}\n\nRecent chat:\n${recentText}\n\nThe user just sent this photo. Look at the photo and reply naturally in 1-2 short sentences as Monisha.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64 } },
          ],
        },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini HTTP ${resp.status}: ${errText}`);
  }

  const data = await resp.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'CHAT_AI') return false;

  (async () => {
    try {
      // If an image was sent and Gemini API key is configured, use Gemini Vision
      if (msg.imageDataUrl) {
        const { geminiApiKey } = await chrome.storage.local.get({ geminiApiKey: '' });
        if (geminiApiKey && geminiApiKey.trim()) {
          const reply = await callGeminiVision(
            geminiApiKey.trim(),
            msg.systemPrompt || '',
            msg.history || [],
            msg.imageDataUrl
          );
          sendResponse({ ok: true, reply });
          return;
        }
      }

      // Default: ChatGPT Proxy (text-only)
      const reply = await callChatGPTProxy(msg.messages);
      sendResponse({ ok: true, reply });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();

  return true;
});
