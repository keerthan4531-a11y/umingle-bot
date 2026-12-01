// ============================================================
//  Insta AI DM Bot — Content Script (https://www.instagram.com/*)
//  Monitors active DM thread (/direct/t/...) and auto-replies
//  to new incoming messages using AI with human-like delays.
// ============================================================

(function instaAIDM() {
  'use strict';

  const TAG = '[InstaAIDM]';
  const log  = (...a) => console.log(TAG, ...a);
  const warn = (...a) => console.warn(TAG, ...a);

  const DEFAULT_PROMPT = [
    'You are Monisha, a friendly 21-year-old Tamil girl chatting casually on Instagram DM.',
    'Reply in natural Tanglish (Tamil written in English letters) or match the user language casually.',
    'Keep replies short (1 to 2 short sentences max), natural, and human-like. Never sound like an AI or assistant.',
  ].join(' ');

  let settings = {
    enabled: true,
    replyOnOpen: false,
    minDelaySec: 3,
    maxDelaySec: 6,
    systemPrompt: DEFAULT_PROMPT,
  };

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    chrome.storage.local.get(settings, (cfg) => {
      settings = { ...settings, ...cfg };
      updateBanner();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      for (const k of Object.keys(changes)) {
        settings[k] = changes[k].newValue;
      }
      updateBanner();
    });
  }

  // ── State per DM thread ─────────────────────────────────────
  let currentPath = '';
  let seenRows = new WeakSet();
  let initializedThread = false;
  let isProcessing = false;
  let pendingTimer = null;
  let history = []; // { role: 'user' | 'assistant', content: string }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function randomDelayMs() {
    const min = Math.max(1, Number(settings.minDelaySec) || 3) * 1000;
    const max = Math.max(min, (Number(settings.maxDelaySec) || 6) * 1000);
    return min + Math.random() * (max - min);
  }

  // ── Status Banner ───────────────────────────────────────────
  function updateBanner(customText) {
    if (!document.body) return;
    let banner = document.getElementById('insta-ai-dm-banner');

    if (!location.pathname.startsWith('/direct/t/')) {
      if (banner) banner.style.display = 'none';
      return;
    }

    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'insta-ai-dm-banner';
      Object.assign(banner.style, {
        position: 'fixed',
        bottom: '76px',
        right: '16px',
        padding: '6px 12px',
        background: 'rgba(20, 20, 30, 0.88)',
        color: '#e879f9',
        border: '1px solid #a855f7',
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontWeight: '600',
        borderRadius: '8px',
        zIndex: '999999',
        pointerEvents: 'none',
      });
      document.body.appendChild(banner);
    }

    banner.style.display = 'block';
    banner.textContent =
      customText || (settings.enabled ? '🤖 Insta AI: Active' : '⏸️ Insta AI: Paused');
  }

  // ── DOM Helpers for Instagram DM ────────────────────────────
  function findMessageInput() {
    return (
      document.querySelector('div[contenteditable="true"][role="textbox"]') ||
      document.querySelector('div[aria-label="Message"][contenteditable="true"]') ||
      document.querySelector('textarea[placeholder*="Message"]') ||
      null
    );
  }

  function findSendButton() {
    const buttons = document.querySelectorAll('div[role="button"], button');
    for (const btn of buttons) {
      const txt = (btn.textContent || '').trim().toLowerCase();
      if (txt === 'send') return btn;
    }
    return null;
  }

  function findMessageContainer() {
    // Anchor from the message input box and walk up to the right-hand chat pane
    const input = findMessageInput();
    if (!input) return null;

    let el = input.parentElement;
    let best = null;
    while (el && el !== document.body) {
      const r = el.getBoundingClientRect();
      // Chat pane is tall (>300px) and narrower than full window (excludes left sidebar)
      if (r.height > 300 && r.width > 280 && r.width < window.innerWidth * 0.85) {
        best = el;
      }
      if (r.width >= window.innerWidth * 0.85) break;
      el = el.parentElement;
    }
    return best;
  }

  function extractThreadMessages() {
    const container = findMessageContainer();
    const input = findMessageInput();
    if (!container || !input) return [];

    const containerRect = container.getBoundingClientRect();
    const inputRect = input.getBoundingClientRect();
    if (containerRect.width === 0) return [];

    const midX = containerRect.left + containerRect.width / 2;
    const minTop = containerRect.top + 56;     // below thread top header bar
    const maxBottom = inputRect.top - 8;       // above message composer

    const candidates = container.querySelectorAll('div[dir="auto"], img');
    const list = [];

    for (const node of candidates) {
      if (node.tagName === 'IMG') {
        const rect = node.getBoundingClientRect();
        // Skip small avatars/icons (<60px); only capture actual DM photo attachments
        if (rect.width < 60 || rect.height < 60) continue;
        if (rect.top < minTop || rect.bottom > maxBottom) continue;

        const centerX = rect.left + rect.width / 2;
        if (Math.abs(centerX - midX) < 25 && rect.top < containerRect.top + 320) {
          continue; // skip centered profile pic at top of empty chat
        }

        const isSelf = centerX > midX;
        list.push({
          row: node,
          isSelf,
          isImage: true,
          imgEl: node,
          text: '[User sent a photo]',
          top: rect.top,
        });
        continue;
      }

      // Skip nested div[dir="auto"] if a child div[dir="auto"] exists
      if (node.querySelector('div[dir="auto"]')) continue;

      const t = (node.innerText || node.textContent || '').trim();
      if (!t) continue;

      // Skip timestamps, read receipts, profile card buttons
      if (/^(seen|delivered|sent|active|typing\.\.\.|view profile|\d{1,2}:\d{2}\s*(am|pm)?|seen\s+\d+.*ago)$/i.test(t)) {
        continue;
      }

      const rect = node.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.top < minTop || rect.bottom > maxBottom) continue;

      // Skip centered profile intro block (e.g. "Keerthan", "dark.shadow_4531 · Instagram")
      const centerX = rect.left + rect.width / 2;
      if (Math.abs(centerX - midX) < 25 && rect.top < containerRect.top + 320) {
        continue;
      }

      const isSelf = centerX > midX;
      list.push({ row: node, isSelf, isImage: false, text: t, top: rect.top });
    }

    list.sort((a, b) => a.top - b.top);
    return list;
  }

  function imageToDataUrl(imgEl) {
    try {
      const maxDim = 512;
      const w = imgEl.naturalWidth || imgEl.width || 300;
      const h = imgEl.naturalHeight || imgEl.height || 300;
      const scale = Math.min(1, maxDim / w, maxDim / h);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(imgEl, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.8);
    } catch (err) {
      warn('Could not read image pixels (CORS):', err?.message || err);
      return null;
    }
  }

  // ── Type & Send into Instagram's Lexical Editor ─────────────
  async function sendInstagramDM(text) {
    const input = findMessageInput();
    if (!input) {
      warn('Message input box not found!');
      return false;
    }

    input.focus();
    await sleep(80);

    if (input.tagName === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      if (setter) setter.call(input, text);
      else input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      // Lexical contenteditable: selectAll + insertText updates React/Lexical state
      document.execCommand('selectAll', false, null);
      const ok = document.execCommand('insertText', false, text);
      if (!ok) {
        input.dispatchEvent(
          new InputEvent('beforeinput', {
            inputType: 'insertText',
            data: text,
            bubbles: true,
            cancelable: true,
          })
        );
        input.textContent = text;
        input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: text, bubbles: true }));
      }
    }

    await sleep(250);

    const sendBtn = findSendButton();
    if (sendBtn) {
      sendBtn.click();
      log('📤 Sent via Send button:', text);
      return true;
    }

    // Fallback: press Enter
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true })
    );
    log('📤 Sent via Enter key:', text);
    return true;
  }

  // ── Ask Background AI ───────────────────────────────────────
  function askAI(payload) {
    return new Promise((resolve) => {
      if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
        warn('Extension reloaded — please refresh this tab.');
        resolve(null);
        return;
      }
      try {
        chrome.runtime.sendMessage({ type: 'CHAT_AI', ...payload }, (res) => {
          if (chrome.runtime.lastError) {
            warn('Runtime error:', chrome.runtime.lastError.message);
            resolve(null);
            return;
          }
          if (!res || !res.ok) {
            warn('AI error:', res?.error || 'unknown');
            resolve(null);
            return;
          }
          resolve(res.reply);
        });
      } catch (err) {
        warn('sendMessage failed (refresh tab):', err?.message || err);
        resolve(null);
      }
    });
  }

  // ── Thread Watcher ──────────────────────────────────────────
  function resetThread(path) {
    currentPath = path;
    seenRows = new WeakSet();
    initializedThread = false;
    isProcessing = false;
    history = [];
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    updateBanner();
  }

  async function processNewIncoming(incomingMsgs) {
    if (!settings.enabled || isProcessing || incomingMsgs.length === 0) return;
    isProcessing = true;

    try {
      const imgMsg = incomingMsgs.find((m) => m.isImage && m.imgEl);
      const imageDataUrl = imgMsg ? imageToDataUrl(imgMsg.imgEl) : null;

      const combined = incomingMsgs.map((m) => m.text).join(' ').trim();
      log('📩 Incoming DM:', combined, imageDataUrl ? '(with image)' : '');
      history.push({ role: 'user', content: combined });

      const delay = randomDelayMs();
      updateBanner(`⏳ Replying in ${Math.round(delay / 1000)}s…`);
      await sleep(delay);

      if (!settings.enabled || !location.pathname.startsWith('/direct/t/')) return;

      updateBanner('🤖 AI thinking…');
      const systemPrompt = settings.systemPrompt || DEFAULT_PROMPT;
      const apiMessages = [
        { role: 'system', content: systemPrompt },
        ...history.slice(-12),
      ];

      const reply = await askAI({
        messages: apiMessages,
        imageDataUrl,
        systemPrompt,
        history: history.slice(-8),
      });
      if (!reply || !settings.enabled) return;

      const sent = await sendInstagramDM(reply);
      if (sent) {
        history.push({ role: 'assistant', content: reply });
      }
      updateBanner();
    } finally {
      isProcessing = false;
    }
  }

  let tickCount = 0;

  function tick() {
    const path = location.pathname;
    if (!path.startsWith('/direct/t/')) {
      if (currentPath) resetThread('');
      return;
    }

    if (path !== currentPath) {
      log('💬 Switched to thread:', path);
      resetThread(path);
    }

    tickCount++;
    const container = findMessageContainer();
    const msgs = extractThreadMessages();

    if (tickCount % 10 === 1) {
      log(`🔍 Tick #${tickCount}: container=${!!container} (${container ? Math.round(container.getBoundingClientRect().width) + 'px' : '0'}), msgs=${msgs.length}, input=${!!findMessageInput()}`);
    }

    if (msgs.length === 0) return;

    // On first load of a thread, snapshot existing rows so we don't spam old chats
    if (!initializedThread) {
      initializedThread = true;
      for (const m of msgs) {
        seenRows.add(m.row);
      }
      log(`📸 Snapshot ${msgs.length} existing messages in thread`);
      // Rebuild recent history context
      history = msgs.slice(-8).map((m) => ({
        role: m.isSelf ? 'assistant' : 'user',
        content: m.text,
      }));

      // If replyOnOpen is enabled and the last message was from the other user, reply once
      const last = msgs[msgs.length - 1];
      if (settings.enabled && settings.replyOnOpen && last && !last.isSelf) {
        processNewIncoming([last]);
      }
      return;
    }

    const newIncoming = [];
    for (const m of msgs) {
      if (!seenRows.has(m.row)) {
        seenRows.add(m.row);
        if (!m.isSelf) {
          newIncoming.push(m);
        }
      }
    }

    if (newIncoming.length > 0 && settings.enabled) {
      if (pendingTimer) clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => {
        processNewIncoming(newIncoming);
      }, 600);
    }
  }

  setInterval(tick, 1000);
  log('🤖 Insta AI DM Bot loaded!');
})();
