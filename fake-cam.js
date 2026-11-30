// ============================================================
//  Umingle Auto Filter — Fake Camera (Virtual Webcam)
//  Replaces real camera video with a canvas-based fake feed.
//  Runs in MAIN world at document_start (before page JS).
//  Audio (mic) is kept real so the user can still talk.
// ============================================================

(function () {
  'use strict';

  const TAG = '[FakeCam]';
  const origGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);

  // ── Canvas setup ────────────────────────────────────────────
  const W = 640, H = 480;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  let fakeCamEnabled = true;
  let customImage = null;
  let customImageLoaded = false;
  let fakeVideo = null;
  let fakeVideoReady = false;
  let t = 0;

  function loadFakeVideo(url) {
    if (!url || (fakeVideo && fakeVideo.src === url)) return;
    console.log(TAG, '🎬 Loading fake loop video...');
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.loop = true;
    vid.muted = true;
    vid.playsInline = true;
    vid.autoplay = true;
    vid.src = url;
    vid.addEventListener('canplay', () => {
      fakeVideo = vid;
      fakeVideoReady = true;
      vid.play().catch((err) => console.warn(TAG, 'Video play deferred:', err.message));
      console.log(TAG, '✅ Fake loop video ready:', vid.videoWidth + 'x' + vid.videoHeight);
    });
    vid.addEventListener('error', () => {
      console.warn(TAG, '⚠️ Could not load fake video');
    });
    vid.load();
  }

  function loadAvatarUrl(url) {
    if (!url) {
      customImage = null;
      customImageLoaded = false;
      return;
    }
    console.log(TAG, 'Loading custom avatar...');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      customImage = img;
      customImageLoaded = true;
      console.log(TAG, '✅ Custom avatar loaded:', img.width + 'x' + img.height);
    };
    img.onerror = () => {
      customImage = null;
      customImageLoaded = false;
      console.warn(TAG, '⚠️ Could not load avatar image, using default animation');
    };
    img.src = url;
  }

  // ── Listen for settings & custom media from isolated world ─
  window.addEventListener('__umingle_settings__', (e) => {
    const detail = e.detail || {};
    if (typeof detail.fakeCamEnabled === 'boolean') {
      fakeCamEnabled = detail.fakeCamEnabled;
      console.log(TAG, 'Fake camera enabled:', fakeCamEnabled);
    }
    if (detail.videoUrl) {
      loadFakeVideo(detail.videoUrl);
    }
    if ('avatarUrl' in detail) {
      loadAvatarUrl(detail.avatarUrl);
    }
  });

  window.addEventListener('__umingle_avatar_url__', (e) => {
    loadAvatarUrl(e.detail);
  });

  function drawCoverFit(source, srcW, srcH) {
    const srcRatio = srcW / srcH;
    const canvasRatio = W / H;
    let sx = 0, sy = 0, sw = srcW, sh = srcH;
    if (srcRatio > canvasRatio) {
      sw = srcH * canvasRatio;
      sx = (srcW - sw) / 2;
    } else {
      sh = srcW / canvasRatio;
      sy = (srcH - sh) / 2;
    }
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, W, H);
  }

  // ── Draw loop — runs continuously on the canvas ─────────────
  function drawFrame() {
    t += 0.015;

    if (customImageLoaded && customImage) {
      drawCoverFit(customImage, customImage.width, customImage.height);
      const alpha = 0.02 + 0.01 * Math.sin(t * 2);
      ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
      ctx.fillRect(0, 0, W, H);
    } else if (fakeVideoReady && fakeVideo && fakeVideo.readyState >= 2) {
      if (fakeVideo.paused) fakeVideo.play().catch(() => {});
      drawCoverFit(fakeVideo, fakeVideo.videoWidth, fakeVideo.videoHeight);
    } else {
      drawDefaultScene();
    }

    requestAnimationFrame(drawFrame);
  }

  function drawDefaultScene() {
    // Dark gradient background (like a dimly lit room)
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1a1a2e');
    grad.addColorStop(0.5, '#16213e');
    grad.addColorStop(1, '#0f3460');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle moving light effect (simulates screen glow)
    const lightX = W / 2 + Math.sin(t) * 60;
    const lightY = H / 3 + Math.cos(t * 0.7) * 30;
    const glow = ctx.createRadialGradient(lightX, lightY, 10, lightX, lightY, 250);
    glow.addColorStop(0, 'rgba(100, 120, 200, 0.12)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Silhouette (head + shoulders)
    ctx.fillStyle = '#0d0d1a';
    // Head
    ctx.beginPath();
    ctx.ellipse(W / 2, H * 0.35, 55, 65, 0, 0, Math.PI * 2);
    ctx.fill();
    // Shoulders
    ctx.beginPath();
    ctx.ellipse(W / 2, H * 0.75, 130, 90, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Slight noise/grain for realism
    if (Math.random() > 0.6) {
      for (let i = 0; i < 40; i++) {
        const nx = Math.random() * W;
        const ny = Math.random() * H;
        const na = Math.random() * 0.04;
        ctx.fillStyle = `rgba(255,255,255,${na})`;
        ctx.fillRect(nx, ny, 1, 1);
      }
    }
  }

  // Start rendering
  drawFrame();

  // ── Capture canvas as a 30fps MediaStream ───────────────────
  const fakeVideoStream = canvas.captureStream(30);

  // ── Override getUserMedia ───────────────────────────────────
  navigator.mediaDevices.getUserMedia = async function (constraints) {
    // Only intercept if fakeCam is enabled AND video is requested
    if (!fakeCamEnabled || !constraints || !constraints.video) {
      return origGetUserMedia(constraints);
    }

    console.log(TAG, '🎥 getUserMedia intercepted — serving fake video');

    const fakeStream = new MediaStream();

    // Add fake video track
    const videoTrack = fakeVideoStream.getVideoTracks()[0];
    if (videoTrack) {
      fakeStream.addTrack(videoTrack);
    }

    // Keep real audio (mic) if requested
    if (constraints.audio) {
      try {
        const realAudio = await origGetUserMedia({ audio: constraints.audio });
        const audioTrack = realAudio.getAudioTracks()[0];
        if (audioTrack) {
          fakeStream.addTrack(audioTrack);
          console.log(TAG, '🎤 Real microphone attached');
        }
      } catch (err) {
        console.warn(TAG, '⚠️ Could not get microphone:', err.message);
      }
    }

    console.log(TAG, '✅ Fake stream ready — video: canvas, audio: real mic');
    return fakeStream;
  };

  // Also override older getUserMedia APIs for safety
  if (navigator.getUserMedia) {
    const origLegacy = navigator.getUserMedia.bind(navigator);
    navigator.getUserMedia = function (constraints, onSuccess, onError) {
      navigator.mediaDevices.getUserMedia(constraints)
        .then(onSuccess)
        .catch(onError || (() => {}));
    };
  }

  console.log(TAG, '🎭 Fake camera installed — your real face will NOT be shown');

})();
