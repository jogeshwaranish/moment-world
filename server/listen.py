# Turns recorded speech into text on this computer. Reads raw 16 kHz sound from
# standard input, prints the words.
import sys
import numpy as np
from faster_whisper import WhisperModel

sound = np.frombuffer(sys.stdin.buffer.read(), dtype=np.int16).astype(np.float32) / 32768
model = WhisperModel("small.en", device="cpu", compute_type="int8")
parts, _ = model.transcribe(sound, vad_filter=True, beam_size=5)
print(" ".join(p.text.strip() for p in parts))
