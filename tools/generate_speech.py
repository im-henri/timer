"""Rebuild the English cues locally. The tablet only needs the resulting MP3s.

Install kokoro-onnx==0.6.1 and FFmpeg. Download kokoro-v1.0.onnx and voices-v1.0.bin
from https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1
and run python tools/generate_speech.py PATH_TO_MODEL_DIRECTORY.
"""

import argparse
import json
import re
import subprocess
from pathlib import Path

import numpy as np
import onnxruntime as rt
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parents[1]
VOICES = {"heart": "af_heart", "michael": "am_michael"}
PROMPTS = {
    "ready": "Get ready!",
    "3": "Three!",
    "2": "Two!",
    "1": "One!",
    "go": "Go!",
    "rest": "Rest.",
    "switch": "Switch sides!",
    "done": "Workout complete. Great work!",
}
SPOKEN = {
    "AC-DC/Scrissor Jump": "AC DC scissor jump",
    "Hand-leg Touch Jump": "hand leg touch jump",
    "Cross-Body Sit-Ups": "cross body sit ups",
    "Push-Ups": "push ups",
}


def prompts():
    yield from PROMPTS.items()
    workout = json.loads((ROOT / "Workouts/jokkeri_ventti.json").read_text(encoding="utf-8"))
    for exercise in workout["exercises"]:
        name = exercise["name"]
        slug = re.sub("[^a-z0-9]+", "-", name.lower()).strip("-")
        yield slug, f"Up next, {SPOKEN.get(name, name.lower())}."


def save_clip(path, samples, rate):
    # Keep a little room around consonants, but start each count on the beat.
    voiced = np.flatnonzero(np.abs(samples) > 0.002)
    start = max(0, voiced[0] - int(rate * 0.035))
    samples = samples[start:voiced[-1] + int(rate * 0.07)]
    if path.stem in ("3", "2", "1") and len(samples) > rate * 0.85:
        raise ValueError(f"{path} is too long for the countdown")
    # Match the spoken levels and limit peaks before encoding.
    gain = 0.14 / np.sqrt(np.mean(samples ** 2))
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1",
        "-i", "pipe:0", "-af", f"volume={gain},alimiter=limit=0.82:level=false:latency=true",
        "-codec:a", "libmp3lame", "-b:a", "80k", str(path),
    ], check=True, input=samples.astype("<f4").tobytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("models", type=Path)
    args = parser.parse_args()
    options = rt.SessionOptions()
    options.intra_op_num_threads = 4
    session = rt.InferenceSession(str(args.models / "kokoro-v1.0.onnx"), options,
                                  providers=["CPUExecutionProvider"])
    model = Kokoro.from_session(session, str(args.models / "voices-v1.0.bin"))
    for name, voice in VOICES.items():
        folder = ROOT / "speech" / name
        folder.mkdir(parents=True, exist_ok=True)
        for cue, text in prompts():
            samples, rate = model.create(text, voice, speed=0.98)
            save_clip(folder / f"{cue}.mp3", samples, rate)


if __name__ == "__main__":
    main()
