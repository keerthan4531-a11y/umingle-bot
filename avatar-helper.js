// ============================================================
//  Passes the avatar image URL from isolated world to main world.
//  Runs at document_start in ISOLATED world (has chrome.runtime).
// ============================================================

(function () {
  const avatarUrl = chrome.runtime.getURL('fake-avatar.jpg');

  // Check if the avatar file exists by trying to fetch it
  fetch(avatarUrl, { method: 'HEAD' })
    .then(res => {
      if (res.ok) {
        console.log('[AvatarHelper] Custom avatar found, sending URL to fake-cam');
        window.dispatchEvent(new CustomEvent('__umingle_avatar_url__', { detail: avatarUrl }));
      } else {
        console.log('[AvatarHelper] No custom avatar (fake-avatar.jpg) — using default animation');
      }
    })
    .catch(() => {
      console.log('[AvatarHelper] No custom avatar — using default animation');
    });
})();
