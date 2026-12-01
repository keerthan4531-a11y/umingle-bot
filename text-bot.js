// ============================================================
//  Umingle AI Text Bot — Content Script (https://umingle.com/text/)
//  1. Waits up to 3s on new chat; if stranger doesn't text, sends "hi tamil ah"
//  2. If stranger texts first, asks "hi tamil ah"
//  3. Skips non-Tamil users; chats in Tanglish as "Monisha" for Tamil users
// ============================================================

(function umingleTextBot() {
  'use strict';

  const TAG = '[UmingleTextBot]';
  const log  = (...a) => console.log(TAG, ...a);
  const warn = (...a) => console.warn(TAG, ...a);

  let botEnabled = true;

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    chrome.storage.local.get({ textBotEnabled: true }, (cfg) => {
      botEnabled = cfg.textBotEnabled !== false;
      updateBanner(botEnabled ? '🤖 Text Bot: Ready' : '⏸️ Text Bot: Paused');
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.textBotEnabled) {
        botEnabled = changes.textBotEnabled.newValue !== false;
        updateBanner(botEnabled ? '🤖 Text Bot: Ready' : '⏸️ Text Bot: Paused');
      }
    });
  }

  // ── System Prompt for Monisha ───────────────────────────────
  const SYSTEM_PROMPT = [
    'You are Monisha (also spelled Monisa), a friendly, casual 21-year-old Tamil girl chatting on Umingle text chat.',
    'Always reply in casual Tanglish (Tamil words written in English letters, like "hii", "naa nalla irukken", "neenga enga irunthu", "enna panreenga").',
    'If someone asks your name, say your name is Monisha.',
    'Keep replies very short, natural, and human-like (1 to 2 short sentences max). Never sound like an AI or assistant. No markdown or bullet points.',
    'IMPORTANT: If the stranger clearly says they are NOT Tamil, do not know Tamil, or only speak Hindi/Telugu/Malayalam/Kannada/other non-Tamil languages, reply with ONLY the exact token [[SKIP]] and nothing else.',
  ].join(' ');

  // ── Non-Tamil / Tamil keyword helpers ───────────────────────
  const NON_TAMIL_REGEX = /\b(no|nope|nah|hindi|telugu|malayalam|kannada|urdu|bengali|marathi|punjabi|gujarati|odia|arabic|spanish|french|russian|not tamil|no tamil|tamil illa|dont know tamil|don't know tamil|english only)\b/i;
  const TAMIL_YES_REGEX = /(\b(yes|yeah|yup|ya|ama|aama|haa|haan|hmm|hm|tamil|tamilan|tamilachi|tanglish|sari|seri|sollu|epdi|eppadi|enna|iruka|irukken|irukinga|machan|thala|bro|sis|da|di|nga|vanakkam|naan|neenga)\b|[\u0B80-\u0BFF])/i;

  // ── State per chat session ──────────────────────────────────
  let chatActive = false;
  let greetingTimer = null;
  let replyDebounce = null;
  let askedTamil = false;
  let tamilConfirmed = false;
  let isProcessing = false;
  let processedNodeSet = new WeakSet();
  let pendingMsgs = [];
  let history = []; // { role: 'user' | 'assistant', content: string }

  // ── Banner UI ───────────────────────────────────────────────
  function updateBanner(text) {
    if (!document.body) return;
    let banner = document.getElementById('umingle-text-bot-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'umingle-text-bot-banner';
      Object.assign(banner.style, {
        position: 'fixed',
        top: '8px',
        right: '8px',
        padding: '6px 14px',
        background: 'rgba(18, 16, 28, 0.88)',
        color: '#b794ff',
        border: '1px solid #673ddc',
        fontFamily: 'monospace',
        fontSize: '12px',
        borderRadius: '6px',
        zIndex: '999999',
        pointerEvents: 'none',
      });
      document.body.appendChild(banner);
    }
    banner.textContent = text;
  }

  // ── DOM Helpers ─────────────────────────────────────────────
  function getSkipButton() {
    return document.querySelector('button.skipButton');
  }

  function isChatActive() {
    const btn = getSkipButton();
    if (!btn) return false;
    const label = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (btn.classList.contains('new') || label.startsWith('start') || label.startsWith('new')) {
      return false;
    }
    if (document.querySelector('#mainMessages .disconnectMessage')) {
      return false;
    }
    return true;
  }

  function triggerRealClick(el) {
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function skipChat(reason) {
    log('⏭️ Skipping chat:', reason);
    updateBanner('⏭️ Skipping: ' + reason);
    clearTimers();

    const btn = getSkipButton();
    if (!btn || btn.disabled) return;
    const label = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (btn.classList.contains('new') || label.startsWith('start') || label.startsWith('new')) return;

    triggerRealClick(btn);
    await sleep(80);
    const updated = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (btn.classList.contains('really') || updated.includes('really')) {
      triggerRealClick(btn);
    }
  }

  function sendChatMessage(text) {
    const input = document.querySelector('textarea.messageInput');
    const sendBtn = document.querySelector('button.sb[aria-label="Send Message"], button.sb');
    if (!input) {
      warn('Message input not found!');
      return false;
    }

    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (setter) {
      setter.call(input, text);
    } else {
      input.value = text;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    if (sendBtn && !sendBtn.disabled) {
      sendBtn.click();
    } else {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true })
      );
    }
    log('📤 Sent:', text);
    return true;
  }

  // ── Extract new stranger messages from #mainMessages ────────
  function getNewStrangerMessages() {
    const container = document.getElementById('mainMessages');
    if (!container) return [];

    const results = [];
    for (const child of container.children) {
      if (processedNodeSet.has(child)) continue;
      if (
        child.classList.contains('firstRules') ||
        child.classList.contains('disconnectMessage') ||
        child.classList.contains('info')
      ) {
        processedNodeSet.add(child);
        continue;
      }

      const senderSpan = child.querySelector('span');
      if (!senderSpan) continue; // system message without sender span

      const isSelf =
        senderSpan.classList.contains('You') ||
        senderSpan.textContent.trim().toLowerCase() === 'you';

      processedNodeSet.add(child);
      if (isSelf) continue;

      // Clone and remove sender span to get clean message text
      const clone = child.cloneNode(true);
      const spanInClone = clone.querySelector('span');
      if (spanInClone) spanInClone.remove();
      const msgText = clone.textContent.replace(/^:\s*/, '').trim();

      if (msgText) {
        results.push(msgText);
      }
    }
    return results;
  }

  // ── Ask Background LLM ──────────────────────────────────────
  function askAI(messages) {
    return new Promise((resolve) => {
      if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
        warn('Extension reloaded — please refresh this tab.');
        resolve(null);
        return;
      }
      try {
        chrome.runtime.sendMessage({ type: 'CHAT_AI', messages }, (res) => {
          if (chrome.runtime.lastError) {
            warn('Runtime message error:', chrome.runtime.lastError.message);
            resolve(null);
            return;
          }
          if (!res || !res.ok) {
            warn('AI API error:', res?.error || 'unknown');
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

  // ── Session Lifecycle ───────────────────────────────────────
  function clearTimers() {
    if (greetingTimer) {
      clearTimeout(greetingTimer);
      greetingTimer = null;
    }
    if (replyDebounce) {
      clearTimeout(replyDebounce);
      replyDebounce = null;
    }
  }

  function resetSession() {
    clearTimers();
    askedTamil = false;
    tamilConfirmed = false;
    isProcessing = false;
    processedNodeSet = new WeakSet();
    pendingMsgs = [];
    history = [];
  }

  function startNewChatSession() {
    resetSession();
    // Mark any pre-existing nodes (like .firstRules) as processed
    getNewStrangerMessages();

    log('💬 New chat detected — waiting 3s for stranger...');
    updateBanner('🤖 Chat connected (3s wait)');

    greetingTimer = setTimeout(() => {
      greetingTimer = null;
      if (!botEnabled || !isChatActive() || askedTamil) return;
      askedTamil = true;
      const greeting = 'hi tamil ah';
      history.push({ role: 'assistant', content: greeting });
      sendChatMessage(greeting);
      updateBanner('🤖 Asked: hi tamil ah');
    }, 3000);
  }

  // ── Handle incoming stranger messages ───────────────────────
  async function handleIncomingMessages(newMsgs) {
    if (!botEnabled || !isChatActive() || newMsgs.length === 0) return;

    // Stranger texted! Cancel the 3s greeting timer if still pending
    if (greetingTimer) {
      clearTimeout(greetingTimer);
      greetingTimer = null;
    }

    const combined = newMsgs.join(' ').trim();
    log('📩 Stranger:', combined);
    history.push({ role: 'user', content: combined });

    // Check explicit non-Tamil before anything else
    if (!tamilConfirmed && NON_TAMIL_REGEX.test(combined)) {
      await skipChat('Non-Tamil');
      return;
    }

    // Step 1: If we haven't asked "hi tamil ah" yet, ask now
    if (!askedTamil) {
      askedTamil = true;
      const q = 'hi tamil ah';
      history.push({ role: 'assistant', content: q });
      await sleep(350);
      if (isChatActive()) {
        sendChatMessage(q);
        updateBanner('🤖 Asked: hi tamil ah');
      }
      return;
    }

    // Step 2: Check Tamil confirmation if not yet confirmed
    if (!tamilConfirmed) {
      if (TAMIL_YES_REGEX.test(combined)) {
        tamilConfirmed = true;
        log('✅ Tamil confirmed!');
        updateBanner('💬 Monisha chatting (Tamil)');
      } else {
        log('🤔 Ambiguous reply, letting AI decide or skip...');
      }
    }

    // Step 3: Call ChatGPT Proxy AI as Monisha
    if (isProcessing) return;
    isProcessing = true;
    updateBanner('🤖 Monisha typing…');

    try {
      const apiMessages = [
        { role: 'system', content: SYSTEM_PROMPT },
        ...history.slice(-12), // keep last 12 turns for context
      ];

      const reply = await askAI(apiMessages);
      if (!reply || !isChatActive() || !botEnabled) return;

      if (reply.includes('[[SKIP]]')) {
        await skipChat('AI detected non-Tamil');
        return;
      }

      tamilConfirmed = true;
      history.push({ role: 'assistant', content: reply });
      sendChatMessage(reply);
      updateBanner('💬 Monisha chatting');
    } finally {
      isProcessing = false;
    }
  }

  // ── Main Watcher Loop + MutationObserver ────────────────────
  function tick() {
    if (!location.pathname.startsWith('/text')) return;

    const active = isChatActive();
    if (active && !chatActive) {
      chatActive = true;
      if (botEnabled) startNewChatSession();
    } else if (!active && chatActive) {
      chatActive = false;
      resetSession();
      updateBanner(botEnabled ? '🤖 Text Bot: Waiting…' : '⏸️ Text Bot: Paused');
    }

    if (chatActive && botEnabled) {
      const newMsgs = getNewStrangerMessages();
      if (newMsgs.length > 0) {
        pendingMsgs.push(...newMsgs);
        if (replyDebounce) clearTimeout(replyDebounce);
        replyDebounce = setTimeout(() => {
          const batch = pendingMsgs.splice(0);
          handleIncomingMessages(batch);
        }, 400);
      }
    }
  }

  const observer = new MutationObserver(() => tick());
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }
  setInterval(tick, 400);

  log('🤖 Umingle AI Text Bot loaded!');
  updateBanner(botEnabled ? '🤖 Text Bot: Ready' : '⏸️ Text Bot: Paused');
})();
