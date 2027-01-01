#!/usr/bin/env python3
"""Turns the recordings of .studioigor/samples-raw/ (see fetch-samples.py) into src/audio/samples/.

Each file is trimmed, mixed to mono, levelled and written as AAC. Long notes get a loop: the end is cross-faded into
what stands before the start, and the loop is followed by a copy of its own beginning. So the file repeats with the
period of the loop all around both loop points, and the delay that a decoder adds at the start cannot open a seam.
Needs only ffmpeg.
"""
import array
import json
import math
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE.parent / '.studioigor' / 'samples-raw'
OUT = HERE.parent / 'src' / 'audio' / 'samples'
SR = 44100
BITRATE = '72k'
NAMES = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
PAD = 0.2        # the repeated beginning of the loop after its end, s
MARGIN = 0.1     # how far inside the repeating part the loop points are, s: the delay a decoder may add or take
FADE = 0.35      # cross-fade that joins the loop, s
LOOP_RMS = 10 ** (-19 / 20)
SHOT_PEAK = 10 ** (-3 / 20)


def decode(path, rate=SR, filters='highpass=f=22'):
    cmd = ['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(rate), *(['-af', filters] if filters else []), '-f', 'f32le', '-']
    return array.array('f', subprocess.run(cmd, capture_output=True, check=True).stdout)


def encode(x, path):
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'aac', '-b:a', BITRATE,
           '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-movflags', '+faststart', str(path)]
    subprocess.run(cmd, input=x.tobytes(), check=True)


def rms(x):
    return math.sqrt(sum(v * v for v in x) / max(1, len(x)))


def pitch(x, rate, expected, span=1.5):
    """MIDI note of `x` near `expected` (YIN)."""
    f = 440 * 2 ** ((expected - 69) / 12)
    lo, hi = int(rate / (f * 2 ** (span / 12))), int(rate / (f * 2 ** (-span / 12))) + 2
    w = max(2048, 6 * hi)
    d = {t: sum((x[i] - x[i + t]) ** 2 for i in range(w)) for t in range(lo - 1, hi + 1)}
    t = min(range(lo, hi), key=d.get)
    a, b, c = d[t - 1], d[t], d[t + 1]
    bend = a - 2 * b + c
    return 69 + 12 * math.log2(rate / (t + (0.5 * (a - c) / bend if bend else 0)) / 440)


def corr(a, b):
    ab = sum(u * v for u, v in zip(a, b))
    return ab / (math.sqrt(sum(u * u for u in a) * sum(v * v for v in b)) or 1)


def trim(x, threshold):
    peak = max(map(abs, x))
    start = next(i for i, v in enumerate(x) if abs(v) > peak * threshold)
    x = x[max(0, start - int(0.004 * SR)):]
    fade = int(0.004 * SR)
    for i in range(fade):
        x[i] *= i / fade
    return x


def flatten(x, start, end):
    """Evens out slow swelling of a held note from `start` on, so that a loop does not pump."""
    hop, win = int(0.05 * SR), int(0.4 * SR)
    env = [rms(x[max(0, i - win // 2):i + win // 2]) for i in range(0, end + hop, hop)]
    ref = sorted(env[start // hop:])[len(env[start // hop:]) // 2]
    gains = [min(1.8, max(0.55, ref / (e or ref))) for e in env]
    ramp = int(0.4 * SR)
    for i in range(max(0, start - ramp), end):
        k = i / hop
        j = int(k)
        g = gains[j] + (gains[min(j + 1, len(gains) - 1)] - gains[j]) * (k - j)
        x[i] *= 1 + (g - 1) * min(1, (i - (start - ramp)) / ramp)


def find_loop(x):
    """Loop points (samples) whose surroundings look most alike."""
    step, w = 8, 2048
    low = array.array('f', (sum(x[i:i + step]) / step for i in range(0, len(x) - step, step)))
    best = (-2, 0, 0)
    for s in (int(t * SR) for t in (1.0, 1.25, 1.5)):
        a = low[(s - w) // step:(s + w) // step]
        found = []
        for e in range(s + int(1.9 * SR), min(s + int(2.9 * SR), len(x) - w - 16), step):
            found.append((corr(a, low[(e - w) // step:(e - w) // step + len(a)]), e))
        for _, e0 in sorted(found, reverse=True)[:6]:
            for e in range(e0 - step, e0 + step + 1):
                c = corr(x[s - w:s + w], x[e - w:e + w])
                if c > best[0]:
                    best = (c, s, e)
    return best


def loop(x):
    flatten(x, int(0.8 * SR), min(len(x), int(4.9 * SR)))
    _, s, e = find_loop(x)
    n = int(FADE * SR)
    head, tail = x[s - n:s], x[e - n:e]
    r = max(0.0, corr(head, tail))
    for i in range(n):
        b = (i + 1) / n
        a = 1 - b
        x[e - n + i] = (a * tail[i] + b * head[i]) / math.sqrt(a * a + b * b + 2 * r * a * b)
    level = LOOP_RMS / rms(x[s:e])
    level = min(level, 0.89 / max(map(abs, x[:e])))
    out = x[:e] + x[s:s + int(PAD * SR)]
    for i in range(len(out)):
        out[i] *= level
    return out, (s / SR + MARGIN, e / SR + MARGIN)


def shot(x, seconds):
    x = x[:int(seconds * SR)]
    n = int(len(x) * 0.3)
    for i in range(n):
        x[len(x) - n + i] *= math.cos(0.5 * math.pi * (i + 1) / n) ** 2
    level = SHOT_PEAK / max(map(abs, x))
    for i in range(len(x)):
        x[i] *= level
    return x


def onset(x):
    """Seconds after which the recording has reached half of its level."""
    hop = int(0.02 * SR)
    levels = [rms(x[i:i + hop]) for i in range(0, min(len(x), int(1.5 * SR)) - hop, hop)]
    half = 0.5 * rms(x[int(0.8 * SR):int(1.4 * SR)])
    return next((i * hop / SR for i, v in enumerate(levels) if v >= half), 0.0)


def layer(x, y, gain):
    """Two recordings as one, each brought to the same level first."""
    n = min(len(x), len(y))
    a, b = (1 / rms(v[SR:3 * SR]) for v in (x, y))
    out = array.array('f', ((a * u + gain * b * v) for u, v in zip(x[:n], y[:n])))
    peak = max(map(abs, out))
    return array.array('f', (v / peak for v in out))


def note_of(name, octave):
    """'F#3' or 'D#1_v2' as a MIDI note; the names of the source count octaves from another place."""
    name = name.split('_')[0]
    return NAMES[name[:-1]] + 12 * (int(name[-1]) + 1 + octave)


def build(spec, only=()):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / 'manifest.json'
    manifest = json.loads(path.read_text()) if only and path.exists() else {}
    report = []
    for name, inst in spec['instruments'].items():
        if only and name not in only:
            continue
        zones = []
        for i, note in enumerate(inst['notes'].split()):
            source = RAW / inst['repo'] / inst['dir'] / inst['files'].replace('{}', note)
            expected = inst['midi'][i] if 'midi' in inst else note_of(note, inst.get('nameOctave', spec['nameOctave']))
            x = trim(decode(source), 0.02 if inst['kind'] == 'loop' else 0.01)
            under = inst.get('under')
            if under:
                x = layer(x, trim(decode(RAW / inst['repo'] / under['dir'] / under['files'].replace('{}', under['notes'].split()[i])), 0.02), under['gain'])
            if inst['kind'] == 'loop':
                out, points = loop(x)
            else:
                out, points = shot(x, inst['seconds']), None
            file = f'{name}-{round(expected)}'
            encode(out, OUT / f'{file}.m4a')
            back = decode(OUT / f'{file}.m4a', filters='')
            midi, check = expected, None
            # The pitch of a layered organ is the one of its key: its strongest partials are whole octaves above.
            if 'midi' not in inst and not under:
                at = int((points[0] if points else 0.08) * SR)
                midi = pitch(x[at:at + SR], SR, expected)
                check = 100 * (pitch(back[at:at + SR], SR, expected) - midi)
            seam = None
            if points:
                a, b = (int(p * SR) for p in points)
                seam = corr(back[a - 1024:a + 1024], back[b - 1024:b + 1024])
            zones.append([file, round(midi, 3), *([round(onset(out), 3), *(round(p, 5) for p in points)] if points else [])])
            report.append((file, midi - expected, check, seam, len(out) / SR, (OUT / f'{file}.m4a').stat().st_size))
            print(f'{file:18} off {100 * (midi - expected):+5.0f} ct' + (f', coded {check:+4.1f} ct' if check is not None else '') +
                  (f', seam {seam:.3f}' if seam is not None else '') + f', {len(out) / SR:.2f} s, {report[-1][5] // 1024} KB', flush=True)
        manifest[name] = zones
    path.write_text('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in manifest.items()) + '\n}\n')
    print(f'{len(report)} files, {sum(r[5] for r in report) / 1e6:.2f} MB, {sum(r[4] for r in report):.0f} s')
    bad = [r[0] for r in report if (r[2] is not None and abs(r[2]) > 5) or (r[3] is not None and r[3] < 0.9)]
    if bad:
        print('check by ear:', ' '.join(bad))


if __name__ == '__main__':
    build(json.loads((HERE / 'samples.json').read_text()), tuple(sys.argv[1:]))
