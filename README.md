# Umingle Auto Filter (Chrome Extension MV3)

100% local, browser-only Chrome Extension for **Umingle** that detects gender in real time using `@vladmandic/face-api` and automatically skips male callers, plus a built-in **Fake Camera** (no OBS needed).

## Features

- **Auto-Skip Males:** Scans the remote `<video>` (`#otherVideo`) every 200ms using `tiny_face_detector_model` and `age_gender_model`.
- **Two-Step Skip Handler:** Automatically handles Umingle's `Skip` -> `Really?` confirmation clicks.
- **Hang/Dead-Stream Protection:** Ignores ended WebRTC streams and includes a timeout/watchdog so scanning never freezes.
- **Built-in Fake Camera (No OBS):** Intercepts `getUserMedia` to send a 30fps canvas stream (default dark silhouette animation or any custom image you pick in the popup) while keeping your real microphone active.
- **Popup Control Panel:** Toggle Auto-Skip, adjust confidence threshold, enable/disable Fake Camera, and upload a custom image directly from the extension icon.

## Installation

1. Clone or download this repository.
2. Open Chrome and go to `chrome://extensions/`.
3. Enable **Developer mode** (top-right).
4. Click **Load unpacked** and select the project folder.
5. Open `https://umingle.com/video/` and click the extension icon to configure settings.
