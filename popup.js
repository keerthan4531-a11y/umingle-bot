(function () {
  'use strict';

  const DEFAULT_PROMPT =
    'You are Monisha, a friendly 21-year-old Tamil girl chatting casually on Instagram DM. ' +
    'Reply in natural Tanglish (Tamil written in English letters) or match the user language casually. ' +
    'Keep replies short (1 to 2 short sentences max), natural, and human-like. Never sound like an AI or assistant.';

  const enabledEl     = document.getElementById('enabled');
  const replyOnOpenEl = document.getElementById('replyOnOpen');
  const minDelayEl    = document.getElementById('minDelaySec');
  const maxDelayEl    = document.getElementById('maxDelaySec');
  const geminiKeyEl   = document.getElementById('geminiApiKey');
  const promptEl      = document.getElementById('systemPrompt');
  const saveBtn       = document.getElementById('saveBtn');
  const statusMsg     = document.getElementById('statusMsg');

  function showStatus(txt) {
    statusMsg.textContent = txt;
    setTimeout(() => { statusMsg.textContent = ''; }, 2000);
  }

  chrome.storage.local.get(
    {
      enabled: true,
      replyOnOpen: false,
      minDelaySec: 3,
      maxDelaySec: 6,
      geminiApiKey: '',
      systemPrompt: DEFAULT_PROMPT,
    },
    (cfg) => {
      enabledEl.checked = cfg.enabled;
      replyOnOpenEl.checked = cfg.replyOnOpen;
      minDelayEl.value = cfg.minDelaySec;
      maxDelayEl.value = cfg.maxDelaySec;
      geminiKeyEl.value = cfg.geminiApiKey || '';
      promptEl.value = cfg.systemPrompt;
    }
  );

  function saveAll() {
    chrome.storage.local.set(
      {
        enabled: enabledEl.checked,
        replyOnOpen: replyOnOpenEl.checked,
        minDelaySec: Math.max(1, Number(minDelayEl.value) || 3),
        maxDelaySec: Math.max(1, Number(maxDelayEl.value) || 6),
        geminiApiKey: geminiKeyEl.value.trim(),
        systemPrompt: promptEl.value.trim() || DEFAULT_PROMPT,
      },
      () => showStatus('Saved!')
    );
  }

  enabledEl.addEventListener('change', saveAll);
  replyOnOpenEl.addEventListener('change', saveAll);
  saveBtn.addEventListener('click', saveAll);
})();
