// ============================================================
//  Passes saved settings & custom avatar from ISOLATED world
//  to MAIN world (fake-cam.js).
// ============================================================

(function () {
  const videoUrl = chrome.runtime.getURL('fake-video.mp4');

  function sendSettings(cfg) {
    window.dispatchEvent(
      new CustomEvent('__umingle_settings__', {
        detail: {
          fakeCamEnabled: cfg.fakeCamEnabled !== false,
          avatarUrl: cfg.customAvatarDataUrl || null,
          videoUrl,
        },
      })
    );
  }

  chrome.storage.local.get(
    { fakeCamEnabled: true, customAvatarDataUrl: null },
    sendSettings
  );

  // Live updates when user changes settings in popup
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.fakeCamEnabled || changes.customAvatarDataUrl) {
      chrome.storage.local.get(
        { fakeCamEnabled: true, customAvatarDataUrl: null },
        sendSettings
      );
    }
  });
})();
