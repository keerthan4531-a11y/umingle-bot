// ============================================================
//  Umingle Auto Filter — Content Script
//  Detects gender via face-api.js and auto-skips males.
// ============================================================

(async function umingleAutoFilter() {
  'use strict';

  // ── Config ──────────────────────────────────────────────────
  const CONFIG = {
    autoSkipEnabled:   true,      // toggled live via popup
    scanIntervalMs:    200,       // how often to scan the remote video (ms)
    confidenceThresh:  0.72,      // instant skip if male confidence >= 72%
    streakThresh:      0.60,      // or skip if 2 consecutive scans are male >= 60%
    streakRequired:    2,
    skipDelayMin:      0,         // instant skip (0 ms delay)
    skipDelayMax:      0,
    skipCooldownMs:    800,       // wait after skipping so next person isn't skipped by stale frame
    inputSize:         224,       // TinyFaceDetector size (224 = accurate + fast)
    maxRetries:        3,         // retries if model load fails
    debugMode:         true,      // set false to silence console logs
  };

  // Sync settings from extension popup
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    chrome.storage.local.get(
      { autoSkipEnabled: true, confidenceThresh: 0.72 },
      (cfg) => {
        CONFIG.autoSkipEnabled = cfg.autoSkipEnabled;
        CONFIG.confidenceThresh = cfg.confidenceThresh;
      }
    );
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.autoSkipEnabled) {
        CONFIG.autoSkipEnabled = changes.autoSkipEnabled.newValue;
        showBanner(CONFIG.autoSkipEnabled ? '✅ Scanning active' : '⏸️ Auto-skip paused');
      }
      if (changes.confidenceThresh) {
        CONFIG.confidenceThresh = changes.confidenceThresh.newValue;
      }
    });
  }

  // ── Logging helper ─────────────────────────────────────────
  const TAG = '[UmingleFilter]';
  const log   = (...a) => CONFIG.debugMode && console.log(TAG, ...a);
  const warn  = (...a) => console.warn(TAG, ...a);
  const error = (...a) => console.error(TAG, ...a);

  // ── Load face-api models ──────────────────────────────────
  async function loadModels() {
    const modelPath = chrome.runtime.getURL('models');
    log('Loading models from', modelPath);

    for (let attempt = 1; attempt <= CONFIG.maxRetries; attempt++) {
      try {
        await faceapi.nets.tinyFaceDetector.loadFromUri(modelPath);
        await faceapi.nets.ageGenderNet.loadFromUri(modelPath);
        log('✅ Models loaded successfully on attempt', attempt);
        return true;
      } catch (err) {
        warn(`Model load attempt ${attempt}/${CONFIG.maxRetries} failed:`, err);
        if (attempt < CONFIG.maxRetries) {
          await sleep(1000 * attempt);         // back-off
        }
      }
    }
    error('❌ Could not load models after', CONFIG.maxRetries, 'attempts');
    return false;
  }

  // ── DOM helpers ────────────────────────────────────────────

  /**
   * Find the remote (partner) <video> element.
   * Umingle DOM:
   *   <div class="videoWrapper remote noSelect">
   *     <video id="otherVideo" class="no-context-menu" ...>
   *   Local cam:
   *     <video id="myVideo" muted ...>
   */
  function findRemoteVideo() {
    // Primary: exact Umingle selector
    return document.querySelector('video#otherVideo')
        || document.querySelector('.videoWrapper.remote video')
        || null;
  }

  /**
   * Find the "Next" / "Skip" button.
   * Umingle DOM:
   *   <button class="actionButton purple skipButton noSelect no-context-menu outlined">
   *     <div class="mainText">Start</div>   ← text changes to "Next" during a call
   *     <div class="subText">Esc</div>
   *   </button>
   *
   * Hidden but present:
   *   <button id="nextUser">Next</button>
   */
  function findNextButton() {
    // Primary: the main skip/next action button (visible during calls)
    const skipBtn = document.querySelector('button.skipButton');
    if (skipBtn) return skipBtn;

    // Fallback: hidden #nextUser
    const nextUser = document.querySelector('button#nextUser');
    if (nextUser) return nextUser;

    return null;
  }

  // ── Utility ────────────────────────────────────────────────
  function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  function randomDelay() {
    const { skipDelayMin, skipDelayMax } = CONFIG;
    return skipDelayMin + Math.random() * (skipDelayMax - skipDelayMin);
  }

  function isVideoReady(video) {
    if (
      !video ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0 ||
      video.paused ||
      video.ended
    ) {
      return false;
    }

    // Ignore frozen/ended WebRTC stream after stranger disconnects
    if (video.srcObject && typeof video.srcObject.getVideoTracks === 'function') {
      const tracks = video.srcObject.getVideoTracks();
      if (tracks.length > 0 && !tracks.some(t => t.readyState === 'live')) {
        return false;
      }
    }

    return true;
  }

  // ── Core scan loop ─────────────────────────────────────────
  let scanning = false;
  let scanStartedAt = 0;
  let scanCount = 0;
  let maleStreak = 0;

  async function scanOnce() {
    if (!CONFIG.autoSkipEnabled) return;
    if (!location.pathname.startsWith('/video')) return;

    // Safety watchdog: if a previous scan hung for >5s, unlock it
    if (scanning) {
      if (Date.now() - scanStartedAt > 5000) {
        warn('⚠️ Previous scan hung >5s — resetting lock');
        scanning = false;
      } else {
        return;                   // prevent overlapping scans
      }
    }
    scanning = true;
    scanStartedAt = Date.now();
    scanCount++;

    try {
      const video = findRemoteVideo();

      // Debug: log video state every 10th scan
      if (scanCount % 10 === 1) {
        if (!video) {
          log('🔍 Scan #' + scanCount + ': video#otherVideo NOT FOUND in DOM');
        } else {
          log('🔍 Scan #' + scanCount + ': video found |',
            'readyState=' + video.readyState,
            'size=' + video.videoWidth + 'x' + video.videoHeight,
            'paused=' + video.paused,
            'srcObject=' + !!video.srcObject,
            'src=' + (video.src || 'none')
          );
        }
      }

      if (!video || !isVideoReady(video)) {
        maleStreak = 0;
        return;                   // nothing to scan yet
      }

      let detections;
      try {
        const detectPromise = faceapi
          .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: CONFIG.inputSize, scoreThreshold: 0.5 }))
          .withAgeAndGender();
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Detection timeout (3s)')), 3000)
        );
        detections = await Promise.race([detectPromise, timeoutPromise]);
      } catch (detectErr) {
        // Use warn (not console.error) so transient timeouts don't trigger Chrome's Extension Error badge
        if (scanCount % 10 === 1 || detectErr.message?.includes('timeout')) {
          warn('⚠️ Face detection skipped:', detectErr.message || detectErr);
        }
        return;
      }

      if (!detections || detections.length === 0) {
        maleStreak = 0;
        if (scanCount % 20 === 1) log('No face detected (scan #' + scanCount + ')');
        return;
      }

      // Use the detection with the largest bounding box (most prominent face)
      const best = detections.reduce((a, b) =>
        a.detection.box.area > b.detection.box.area ? a : b
      );

      const { gender, genderProbability, age } = best;
      log(`Detected: ${gender} (${(genderProbability * 100).toFixed(1)}%) age≈${Math.round(age)}`);
      showBanner(`👁️ ${gender} ${(genderProbability * 100).toFixed(0)}% | age≈${Math.round(age)}`);

      if (gender === 'male') {
        if (genderProbability >= CONFIG.streakThresh) {
          maleStreak++;
        } else {
          maleStreak = 0;
        }

        const shouldSkip =
          genderProbability >= CONFIG.confidenceThresh ||
          maleStreak >= CONFIG.streakRequired;

        if (shouldSkip) {
          log(`🚫 Male detected (${(genderProbability * 100).toFixed(1)}%, streak=${maleStreak}) — skipping…`);
          maleStreak = 0;
          await sleep(randomDelay());
          await clickNext();
          await sleep(CONFIG.skipCooldownMs);
        }
      } else if (gender === 'female') {
        maleStreak = 0;
        log(`✅ Female detected (${(genderProbability * 100).toFixed(1)}%) — staying.`);
      }

    } catch (err) {
      warn('Scan error:', err);
    } finally {
      scanning = false;
    }
  }

  function triggerRealClick(el) {
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  async function clickNext() {
    const btn = findNextButton();
    if (!btn) {
      warn('Could not find Next/Skip button — check DOM selectors!');
      return;
    }

    const label = (btn.textContent || '').replace(/\s+/g, ' ').trim();
    const lower = label.toLowerCase();

    if (btn.disabled) {
      warn(`⏭️ Next button found ("${label}") but it is disabled!`);
      return;
    }

    // Don't click if it's in "Start" state (no active call)
    if (btn.classList.contains('new') || lower.startsWith('start')) {
      log(`⏸️ Skip button is in "${label}" state — not clicking.`);
      return;
    }

    log(`⏭️ Clicking Next/Skip button ("${label}")`);
    triggerRealClick(btn);

    // Umingle uses a 2-step confirm: Skip/Stop -> Really? -> Next
    // Check after a tiny delay if it switched to "Really?" and confirm immediately
    await sleep(80);
    const updatedLabel = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (btn.classList.contains('really') || updatedLabel.includes('really')) {
      log('⏭️ Confirming "Really?" second click');
      triggerRealClick(btn);
    }
  }

  // ── Status banner (optional, helps during debugging) ──────
  function showBanner(text) {
    let banner = document.getElementById('umingle-filter-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'umingle-filter-banner';
      Object.assign(banner.style, {
        position: 'fixed',
        top: '8px',
        right: '8px',
        padding: '6px 14px',
        background: 'rgba(0,0,0,0.75)',
        color: '#0f0',
        fontFamily: 'monospace',
        fontSize: '13px',
        borderRadius: '6px',
        zIndex: '999999',
        pointerEvents: 'none',
      });
      document.body.appendChild(banner);
    }
    banner.textContent = text;
  }

  // ── Bootstrap ──────────────────────────────────────────────
  log('Extension injected — waiting for page…');
  showBanner('⏳ Loading models…');

  const modelsOk = await loadModels();
  if (!modelsOk) {
    showBanner('❌ Model load failed');
    return;
  }

  showBanner('✅ Scanning active');
  log('Starting scan loop every', CONFIG.scanIntervalMs, 'ms');

  setInterval(scanOnce, CONFIG.scanIntervalMs);

})();
