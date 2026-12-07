# Articula

Articula is a responsive prototype for spoken English conversation practice, based on the learner workflow in Articula-Final-Manuscript.docx.

## Project layout

- `frontend/` contains the browser UI and avatar artwork.
- `backend/` contains the Python HTTP server and dependencies. The server serves both the frontend and the API on one port.

## Run locally

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe backend/server.py
```

Open http://localhost:8000. The server can also run with plain Python before installing dependencies, with text replies and any matching Microsoft voice available in the browser. The Edge speech service needs internet access. Use an HTTPS host when testing microphone access on a phone. A desktop localhost URL only points to the desktop where the server runs.

## Gemini configuration

Copy `backend/.env.example` to `backend/.env`. In VS Code, open the copied file and replace `PASTE_YOUR_GEMINI_API_KEY_HERE` with your key. The model ID is `gemini-3.5-flash-lite`. Git ignores the file.

The Python server still uses local conversation rules. The Gemini integration will need to load this file and call Gemini before the key can enable AI replies.

## Try the learner flow

1. Preview Ava, Emma, or Guy, then choose a partner.
2. Start a call. Your partner says “Hi!” and waits for you to start the conversation by speaking or typing. The microphone uses the browser's speech recognition service where available. Recognized speech sends automatically when the reply box is empty. If you already have a typed draft, recognized speech is added to that draft for review.
3. End the session or let the eight-minute limit expire. Open the reflection, then retrieve it from Session history.

The Edge speech endpoint uses the voice IDs in the supplied screenshots for Ava and Emma, with a +10 Hz pitch adjustment, and adds Guy as a male US English option at his default pitch. The Edge service receives the text of the partner's lines. The prototype saves transcripts in this browser and does not store raw audio. The animated call avatars respond to speech playback and microphone activity. Follow-up prompts and reflection suggestions use local rules. Gemini, external transcription providers, learner sign-in, and administrator tools are outside this implementation.

## Try Emma’s lip sync

On Practice, press Emma’s voice preview to hear “Hi! Maybe we could go for coffee.” This preview uses a bundled Edge speech clip and timestamps generated from that audio by Rhubarb Lip Sync 1.14.0. The browser plays it locally without making a speech service request. Start a call with Emma to see her greeting tilt. Say or type “I’m not sure” for a subtle lift. These motions use the neutral portrait. Emma can blink while the microphone is listening.

The browser animates a small 2D mouth rig against the audio playback clock. It blends closed lips, open and wide vowels, two rounded vowel shapes, and a lower-lip bite for F/V. Gestures and blinking use separate animation states. The Edge fallback uses word timestamps and pronunciation dictionary entries to estimate phoneme timing. Words outside the dictionary may have no mouth cues.

Ava’s preview and greeting use a bundled Edge clip with Rhubarb cues. Live replies use Edge’s word timings to avoid waiting for a second analysis pass. To generate Rhubarb cues for new clips through the speech endpoint, install `imageio-ffmpeg` and add Rhubarb to `PATH` or set `RHUBARB_PATH`. For an Ava request that accepts JSON, omit the `lipSync` field to use Rhubarb when available.

### Optional Azure Speech timing for Emma

Install the Azure Speech SDK into the same environment as the server.

```powershell
.\.venv\Scripts\python.exe -m pip install azure-cognitiveservices-speech
```

Set the server environment variables `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION` from your Azure Speech resource and restart the server. The server uses Azure synthesis and its timestamped visemes for Emma when those variables are present. Credentials stay on the server. If Azure is unavailable or returns no visemes, the server uses Edge speech and approximate timings.
