(function () {
  'use strict';

  const textBotEl  = document.getElementById('textBotEnabled');
  const autoSkipEl = document.getElementById('autoSkipEnabled');
  const threshEl   = document.getElementById('confidenceThresh');
  const threshVal  = document.getElementById('threshVal');
  const fakeCamEl  = document.getElementById('fakeCamEnabled');
  const fileEl     = document.getElementById('avatarFile');
  const uploadBtn  = document.getElementById('uploadBtn');
  const clearBtn   = document.getElementById('clearBtn');
  const preview    = document.getElementById('avatarPreview');
  const previewImg = document.getElementById('previewImg');
  const statusMsg  = document.getElementById('statusMsg');

  function showStatus(msg) {
    statusMsg.textContent = msg;
    setTimeout(() => { statusMsg.textContent = ''; }, 2000);
  }

  function updateAvatarUI(dataUrl) {
    if (dataUrl) {
      previewImg.src = dataUrl;
      preview.style.display = 'flex';
      clearBtn.style.display = 'block';
    } else {
      preview.style.display = 'none';
      clearBtn.style.display = 'none';
    }
  }

  // Load saved settings
  chrome.storage.local.get(
    {
      textBotEnabled: true,
      autoSkipEnabled: true,
      confidenceThresh: 0.72,
      fakeCamEnabled: true,
      customAvatarDataUrl: null,
    },
    (cfg) => {
      textBotEl.checked = cfg.textBotEnabled;
      autoSkipEl.checked = cfg.autoSkipEnabled;
      const pct = Math.round(cfg.confidenceThresh * 100);
      threshEl.value = pct;
      threshVal.textContent = pct + '%';
      fakeCamEl.checked = cfg.fakeCamEnabled;
      updateAvatarUI(cfg.customAvatarDataUrl);
    }
  );

  textBotEl.addEventListener('change', () => {
    chrome.storage.local.set({ textBotEnabled: textBotEl.checked });
    showStatus('Saved!');
  });

  autoSkipEl.addEventListener('change', () => {
    chrome.storage.local.set({ autoSkipEnabled: autoSkipEl.checked });
    showStatus('Saved!');
  });

  threshEl.addEventListener('input', () => {
    threshVal.textContent = threshEl.value + '%';
  });

  threshEl.addEventListener('change', () => {
    chrome.storage.local.set({ confidenceThresh: Number(threshEl.value) / 100 });
    showStatus('Saved!');
  });

  fakeCamEl.addEventListener('change', () => {
    chrome.storage.local.set({ fakeCamEnabled: fakeCamEl.checked });
    showStatus('Refresh Umingle tab to apply camera change');
  });

  uploadBtn.addEventListener('click', () => fileEl.click());

  fileEl.addEventListener('change', () => {
    const file = fileEl.files && fileEl.files[0];
    if (!file) return;

    // Resize to max 640x480 before storing so it fits easily in storage
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 640, maxH = 480;
        let w = img.width, h = img.height;
        const scale = Math.min(1, maxW / w, maxH / h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        chrome.storage.local.set({ customAvatarDataUrl: dataUrl }, () => {
          updateAvatarUI(dataUrl);
          showStatus('Fake image updated!');
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  clearBtn.addEventListener('click', () => {
    chrome.storage.local.remove('customAvatarDataUrl', () => {
      updateAvatarUI(null);
      showStatus('Reset to default silhouette');
    });
  });
})();
