// ============================================================
//  Umingle Auto Filter — Content Script
//  Detects gender via face-api.js and auto-skips males.
// ============================================================

(async function umingleAutoFilter() {
  'use strict';

  // ── Config ──────────────────────────────────────────────────
  const CONFIG = {
    scanIntervalMs:    500,       // how often to scan the remote video
    confidenceThresh:  0.85,      // minimum gender confidence to act
    skipDelayMin:      1200,      // random delay before clicking Next (ms)
    skipDelayMax:      2000,
    maxRetries:        3,         // retries if model load fails
    debugMode:         true,      // set false to silence console logs
  };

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
    return (
      video &&
      video.readyState >= 2 &&       // HAVE_CURRENT_DATA or more
      video.videoWidth > 0 &&
      video.videoHeight > 0 &&
      !video.paused &&
      !video.ended
    );
  }

  // ── Core scan loop ─────────────────────────────────────────
  let scanning = false;

  let scanCount = 0;

  async function scanOnce() {
    if (scanning) return;         // prevent overlapping scans
    scanning = true;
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
        return;                   // nothing to scan yet
      }

      let detections;
      try {
        detections = await faceapi
          .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }))
          .withAgeAndGender();
      } catch (detectErr) {
        // This often means a CORS/tainted-canvas issue with the video
        if (scanCount % 20 === 1) {
          error('🛑 Face detection threw error (CORS/canvas issue?):', detectErr.message || detectErr);
        }
        return;
      }

      if (!detections || detections.length === 0) {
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

      if (gender === 'male' && genderProbability >= CONFIG.confidenceThresh) {
        log(`🚫 Male detected (${(genderProbability * 100).toFixed(1)}%) — skipping in a moment…`);
        const delay = randomDelay();
        await sleep(delay);
        clickNext();
      } else if (gender === 'female') {
        log(`✅ Female detected (${(genderProbability * 100).toFixed(1)}%) — staying.`);
      }

    } catch (err) {
      warn('Scan error:', err);
    } finally {
      scanning = false;
    }
  }

  function clickNext() {
    const btn = findNextButton();
    if (btn) {
      log('⏭️ Clicking Next/Skip button');
      btn.click();
    } else {
      warn('Could not find Next/Skip button — check DOM selectors!');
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
