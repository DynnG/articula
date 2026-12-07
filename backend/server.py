import argparse
import base64
import asyncio
import json
import os
import shutil
import subprocess
from tempfile import TemporaryDirectory
from functools import lru_cache
from xml.sax.saxutils import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[1] / "frontend"
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "application/javascript; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/assets/Emma-emotes.png": ("assets/Emma-emotes.png", "image/png"),
    "/assets/Emma-neutral.png": ("assets/Emma-neutral.png", "image/png"),
    "/assets/partner-ava.webp": ("assets/partner-ava.webp", "image/webp"),
    "/assets/Ava-blink.svg": ("assets/Ava-blink.svg", "image/svg+xml"),
    "/assets/Ava-greeting.json": ("assets/Ava-greeting.json", "application/json"),
    "/assets/partner-emma.webp": ("assets/partner-emma.webp", "image/webp"),
    "/assets/partner-guy.webp": ("assets/partner-guy.webp", "image/webp"),
    "/assets/partner-milo.webp": ("assets/partner-milo.webp", "image/webp"),
    "/assets/Emma-rhubarb-demo.json": ("assets/Emma-rhubarb-demo.json", "application/json"),
}
VOICES = {
    "Ava": ("en-US-AvaNeural", "+10Hz"),
    "Emma": ("en-US-EmmaNeural", "+10Hz"),
    "Guy": ("en-US-GuyNeural", "+0Hz"),
}


AZURE_MOUTHS = (
    "rest", "ah", "ah", "oh", "eh", "ah", "ee", "oo", "oh", "oo", "oh",
    "ah", "rest", "oh", "eh", "ee", "oo", "eh", "fv", "eh", "eh", "closed",
)
PHONEMES = {
    **dict.fromkeys(("AA", "AE", "AH", "AX"), ("ah",)),
    **dict.fromkeys(("EH", "EY", "ER", "L", "N", "T", "D", "TH", "DH"), ("eh",)),
    **dict.fromkeys(("IY", "IH", "Y", "S", "Z"), ("ee",)),
    **dict.fromkeys(("UH", "UW", "W", "SH", "CH", "JH", "ZH"), ("oo",)),
    **dict.fromkeys(("OW", "AO"), ("oh",)),
    **dict.fromkeys(("AW",), ("ah", "oo")),
    **dict.fromkeys(("AY",), ("ah", "ee")),
    **dict.fromkeys(("OY",), ("oh", "ee")),
    **dict.fromkeys(("M", "B", "P"), ("closed",)),
    **dict.fromkeys(("F", "V"), ("fv",)),
}
DEMO_WORDS = {
    "hi": ["HH", "AY"], "maybe": ["M", "EY", "B", "IY"], "we": ["W", "IY"],
    "could": ["K", "UH", "D"], "go": ["G", "OW"], "for": ["F", "AO", "R"],
    "coffee": ["K", "AO", "F", "IY"],
}


@lru_cache(maxsize=1)
def pronunciations():
    try:
        import cmudict
    except ImportError:
        return {}
    return cmudict.dict()


def estimate_mouths(word, start, duration):
    word = word.lower().strip('.,!?;:" ')
    sounds = DEMO_WORDS.get(word)
    if sounds is None:
        options = pronunciations().get(word, [])
        sounds = options[0] if options else []
    shapes = [shape for sound in sounds for shape in PHONEMES.get(sound.rstrip("012"), ("rest",))]
    if not shapes:
        return []
    return [[round(start + duration * i / len(shapes)), shape] for i, shape in enumerate(shapes)] + [
        [round(start + duration), "rest"]
    ]


async def edge_speech(text, voice):
    import edge_tts

    name, pitch = VOICES[voice]
    stream = edge_tts.Communicate(text, name, rate="+0%", volume="+0%", pitch=pitch, boundary="WordBoundary")
    audio = bytearray()
    cues = []
    async for chunk in stream.stream():
        if chunk["type"] == "audio":
            audio.extend(chunk["data"])
        elif chunk["type"] == "WordBoundary" and voice in ("Emma", "Ava"):
            cues.extend(estimate_mouths(chunk["text"], chunk["offset"] / 10000, chunk["duration"] / 10000))
    if not audio:
        raise RuntimeError("Empty audio stream")
    return bytes(audio), sorted(cues, key=lambda cue: cue[0]), "edge-word-estimate"


def azure_speech(text, voice, key, region):
    import azure.cognitiveservices.speech as speechsdk

    config = speechsdk.SpeechConfig(subscription=key, region=region)
    config.set_speech_synthesis_output_format(speechsdk.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3)
    name, pitch = VOICES[voice]
    synthesizer = speechsdk.SpeechSynthesizer(speech_config=config, audio_config=None)
    cues = []
    def receive_viseme(event):
        if 0 <= event.viseme_id < len(AZURE_MOUTHS):
            cues.append([round(event.audio_offset / 10000), AZURE_MOUTHS[event.viseme_id]])
    synthesizer.viseme_received.connect(receive_viseme)
    markup = (
        '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">'
        f'<voice name="{name}"><prosody pitch="{pitch}">{escape(text)}</prosody></voice></speak>'
    )
    result = synthesizer.speak_ssml_async(markup).get()
    if result.reason != speechsdk.ResultReason.SynthesizingAudioCompleted or not result.audio_data or not cues:
        raise RuntimeError("Azure audio or visemes unavailable")
    return result.audio_data, sorted(cues, key=lambda cue: cue[0]), "azure-viseme"


def rhubarb_mouths(audio, text, executable):
    import imageio_ffmpeg

    shapes = dict(zip("ABCDEFGHX", ("closed", "ee", "eh", "ah", "oh", "oo", "fv", "eh", "rest")))
    with TemporaryDirectory() as directory:
        wav = Path(directory) / "speech.wav"
        dialog = Path(directory) / "dialog.txt"
        dialog.write_text(text, encoding="utf-8")
        subprocess.run(
            [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", "pipe:0", "-ac", "1", str(wav)],
            input=audio, capture_output=True, check=True, timeout=10,
        )
        result = subprocess.run(
            [executable, "-f", "json", "--extendedShapes", "GHX", "-d", str(dialog), str(wav)],
            capture_output=True, check=True, timeout=15,
        )
        cues = json.loads(result.stdout)["mouthCues"]
    return [[round(cue["start"] * 1000), shapes[cue["value"]]] for cue in cues]


class Handler(BaseHTTPRequestHandler):
    def respond(self, status, content_type, payload):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(payload)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        asset = ASSETS.get(self.path.split("?", 1)[0])
        if asset is None:
            self.send_error(404)
            return
        filename, content_type = asset
        self.respond(200, content_type, (FRONTEND / filename).read_bytes())

    def do_POST(self):
        if self.path != "/api/speech":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 8192:
                raise ValueError
            body = json.loads(self.rfile.read(length))
            text, voice = body["text"], body["voice"]
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 1200 or voice not in VOICES:
                raise ValueError
        except (ValueError, KeyError, TypeError):
            self.respond(400, "application/json", b'{"error":"Invalid voice request"}')
            return
        try:
            key = os.getenv("AZURE_SPEECH_KEY")
            region = os.getenv("AZURE_SPEECH_REGION")
            result = None
            if voice == "Emma" and key and region:
                try:
                    result = azure_speech(text, voice, key, region)
                except Exception as error:
                    self.log_error("Falling back from Azure Speech (%s)", type(error).__name__)
            audio, cues, source = result or asyncio.run(asyncio.wait_for(edge_speech(text, voice), timeout=12))
            rhubarb = os.getenv("RHUBARB_PATH") or shutil.which("rhubarb")
            if voice == "Ava" and body.get("lipSync") != "word" and rhubarb and self.headers.get("Accept") == "application/json":
                try:
                    analyzed = rhubarb_mouths(audio, text, rhubarb)
                    if analyzed:
                        cues, source = analyzed, "rhubarb"
                except (ImportError, OSError, subprocess.SubprocessError, ValueError, KeyError, RuntimeError) as error:
                    self.log_error("Falling back from Rhubarb (%s)", type(error).__name__)
        except Exception as error:
            self.log_error("Speech service unavailable (%s)", type(error).__name__)
            self.respond(503, "application/json", b'{"error":"Selected voice unavailable"}')
            return
        if self.headers.get("Accept") == "application/json":
            payload = {"audio": base64.b64encode(audio).decode("ascii"), "cues": cues, "source": source}
            self.respond(200, "application/json", json.dumps(payload).encode("utf-8"))
        else:
            self.respond(200, "audio/mpeg", audio)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default=8000, type=int)
    args = parser.parse_args()
    with ThreadingHTTPServer((args.host, args.port), Handler) as server:
        print(f"Articula running at http://{args.host}:{args.port}", flush=True)
        server.serve_forever()
