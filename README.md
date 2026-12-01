# 💬 Insta AI DM Bot (Chrome Extension)

A Chrome Extension (Manifest V3) that automatically replies to incoming **Instagram DMs** in natural Tanglish/English using AI, with human-like delays.

> ⚠️ **Important Safety Tip:** Instagram has strict bot detection. Always test and run browser automation on a **secondary / alt account**, not your main personal Instagram ID.

---

## ✨ Features

- **Auto-Reply to Incoming DMs:** Monitors `/direct/t/...` threads and replies only to **new incoming messages** (never spams old chat history).
- **Human-Like Delay:** Waits a random delay (default `3–6 seconds`) before replying.
- **Photo Support:** Detects incoming photos in DMs so the bot never breaks:
  - **Without API Key:** Replies naturally via ChatGPT free proxy.
  - **With Free Gemini API Key:** Actually **sees what is in the photo** and replies about it!
- **Customizable Popup:** Toggle ON/OFF, edit the AI persona/prompt, set min/max delay, and add an optional Gemini API key.

---

## 🚀 How to Install & Set Up

### Step 1: Load in Chrome
1. Open Chrome and go to: `chrome://extensions/`
2. Turn ON **Developer mode** (top-right).
3. Click **Load unpacked** and select the **`insta-ai-dm`** folder.

### Step 2: Configure Settings (Optional)
1. Click the **Insta AI DM Bot** icon in Chrome's toolbar.
2. Adjust:
   - **AI Auto-Reply:** ON/OFF
   - **Reply to Last Msg on Open:** Turn ON if you want it to reply to an already-unread last message when opening a chat.
   - **Human-Like Delay:** Min & Max seconds (e.g., `3` to `6`).
   - **Gemini API Key (Optional):** Get a free key from [Google AI Studio](https://aistudio.google.com/) if you want the AI to see incoming photos.
   - **AI Persona / Prompt:** Customize the name, language, and style.
3. Click **Save Settings**.

### Step 3: Start Using
1. Open Instagram Web and go to any DM thread (`https://www.instagram.com/direct/t/...`).
2. Refresh the tab (`Ctrl + Shift + R`) after loading the extension.
3. You will see **`🤖 Insta AI: Active`** at the bottom-right.
4. Any new incoming message in that open thread will automatically receive an AI reply!
