# 🤖 Umingle Auto Filter & AI Bot (Chrome Extension)

100% free, local browser-based Chrome Extension (Manifest V3) for **Umingle**. No backend server or paid API key required!

## ✨ Features

1. **Video Auto-Filter (`/video/`)**
   - Uses `@vladmandic/face-api` (`tiny_face_detector` + `age_gender_model`) locally in your browser.
   - Automatically detects male callers and clicks **Skip → Really?** instantly.
   - Stays connected when a female caller is detected.
2. **Built-in Fake Camera (No OBS Needed)**
   - Replaces your real webcam with a looping video (`fake-video.mp4`), custom image, or dark silhouette animation.
   - Your **real microphone still works** so you can talk normally.
3. **AI Text Chat Bot — "Monisha" (`/text/`)**
   - Automatically greets with `"hi tamil ah"` (either after stranger texts, or after 3 seconds if they don't).
   - Skips non-Tamil callers automatically.
   - Chats in natural **Tanglish** as **Monisha** using the ChatGPT proxy.
4. **Popup Control Panel**
   - Toggle **AI Text Bot**, **Auto-Skip Males**, and **Fake Camera** ON/OFF.
   - Adjust **Male Confidence %** slider (default `72%`).
   - Upload any custom fake camera image directly from the popup.

---

## 🚀 How to Install & Set Up (Step-by-Step)

### Step 1: Download the Code
- Click the green **Code** button on GitHub → **Download ZIP**, and extract it to a folder (or run `git clone https://github.com/keerthan4531-a11y/umingle-bot.git`).

### Step 2: Load in Google Chrome
1. Open Chrome and go to: `chrome://extensions/`
2. Turn ON **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** (top-left).
4. Select the extracted **`umingle-bot`** (or `umingle-filter`) folder.
5. The **Umingle Auto Filter** extension is now active! ✅

### Step 3: Set Up Your Fake Camera (Optional)
- By default, the extension loops `fake-video.mp4` in place of your camera.
- **Want to use your own video?** Replace `fake-video.mp4` in the folder with your own `.mp4` video (keep the same filename `fake-video.mp4`), then click **Reload (🔄)** on `chrome://extensions/`.
- **Want to use a photo instead?** Click the extension icon in Chrome's toolbar → **Choose Fake Image** → pick any photo.

### Step 4: Use on Umingle
- **Video Mode:** Open `https://umingle.com/video/` and click **Start**.
  - Top-right shows `✅ Scanning active` when ready.
- **Text AI Mode:** Open `https://umingle.com/text/` and click **Start**.
  - Top-right shows `🤖 Text Bot: Ready`.

---

## ⚙️ Troubleshooting

- **Extension not updating after changes?**
  Go to `chrome://extensions/`, click **Reload (🔄)** on the extension card, then hard-refresh the Umingle tab (`Ctrl + Shift + R`).
- **Want to hide console logs?**
  Open `content.js` and change `debugMode: true` to `debugMode: false`.
- **Want to check live logs?**
  Press `F12` → **Console** tab and look for `[UmingleFilter]`, `[FakeCam]`, or `[UmingleTextBot]`.
