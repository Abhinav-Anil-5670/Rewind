"""Render the original Rewind demo instrumentals offline. See README.md."""
import re
import subprocess
from pathlib import Path

import numpy as np
from scipy import signal

RATE = 44100
TAU = 2 * np.pi
OUTPUT = Path(__file__).parent / "audio"


def filt(x, hz, kind="lowpass"):
    return signal.sosfilt(signal.butter(2, hz, kind, fs=RATE, output="sos"), x, axis=0)


def pitch(midi):
    return 440 * 2 ** ((midi - 69) / 12)


class Studio:
    def __init__(self, bpm, bars, seed):
        self.beat = 60 / bpm
        self.rng = np.random.default_rng(seed)
        self.mix = np.zeros((round((4 * bars * self.beat + 2.4) * RATE), 2))
        self.send = np.zeros_like(self.mix)
        self.bars = bars

    def place(self, beat, audio, level, pan=0, wet=.15):
        start = max(0, round(beat * self.beat * RATE))
        stop = min(start + len(audio), len(self.mix))
        stereo = audio[:stop-start, None] * (level * np.sqrt([1-pan, 1+pan]))
        self.mix[start:stop] += stereo
        self.send[start:stop] += stereo * wet

    def note(self, voice, beat, key, length, level, pan=0, wet=.2):
        # Release tails extend past note-off. Fractional beat offsets give chords a loose attack.
        hold = length * self.beat
        tail = dict(cloud=1.8, chime=1.1, guitar=.42, keys=.36, bass=.065).get(voice, .17)
        t = np.arange(round((hold + tail) * RATE)) / RATE
        phase = TAU * pitch(key) * t
        attack = .006
        if voice == 'cloud':
            attack = .52
            drift = .28 * np.sin(3*t + key)
            x = (.53*np.sin(phase+drift) + .34*np.sin(phase*1.004-drift)
                 + .22*np.sin(phase*.996) + .18*np.sin(2*phase+drift) + .08*np.sin(3*phase))
            x *= .85 + .15*np.sin(2.7*t + key)
        elif voice in ('keys', 'chime'):
            bell = voice == 'chime'
            mod = (2.73 if bell else 2.001) * phase
            x = np.sin(phase + (1.35 if bell else .94) * np.exp(-5*t) * np.sin(mod))
            x += .22 * np.sin(2.003*phase) * np.exp(-2.9*t)
            x *= np.exp(-t * (1.22 if bell else 1.66))
            if not bell:
                x *= .91 + .09*np.cos(28*t)
        elif voice in ('guitar', 'upright'):
            # Inharmonic damped string modes, pick position and a short filtered nail transient.
            guitar = voice == 'guitar'
            attack = .0018
            x = np.zeros_like(t)
            point = self.rng.uniform(.14, .23)
            for n in range(1, 13 if guitar else 7):
                partial = n * (1 + .000026*n*n)
                strength = np.sin(np.pi*point*n) / n**1.18
                x += strength*np.sin(partial*phase + .045*n*np.exp(-32*t))*np.exp(-t*(1.1 + .22*n**1.45))
            x += .13 * filt(self.rng.standard_normal(len(t)), 4200 if guitar else 900)*np.exp(-112*t)
            x *= 1.6 if guitar else 2.1
        elif voice == 'bass':
            p = phase + .2*(1-np.exp(-60*t))
            x = np.tanh(1.3*np.sin(p) + .45*np.sin(2*p) + .26*np.sin(3*p)*np.exp(-8*t))
        elif voice in ('lead', 'poly'):
            lead = voice == 'lead'
            attack = .026 if lead else .012
            p = phase + (.042*np.sin(31*t)*np.minimum(t*4, 1) if lead else 0)
            x = sum((np.sin(n*p) + .51*np.sin(n*p*1.004)) *
                    np.exp(-t*(n-1)*1.7) / n**1.23 for n in range(1, 10)) / 1.5
        else:
            raise ValueError(voice)
        envelope = np.minimum(t / attack, 1) * np.cos(np.clip((t-hold)/tail, 0, 1)*np.pi/2)**2
        self.place(beat, x*envelope, level*self.rng.uniform(.94, 1.04), pan, wet)

    def drum(self, name, beat, level, pan=0):
        t = np.arange(round(.54*RATE)) / RATE
        noise = self.rng.standard_normal(len(t))
        if name == 'kick':
            x = np.sin(TAU*(50*t + 2.15*(1-np.exp(-55*t))))*np.exp(-10*t)
            x += .25*filt(noise, 3200)*np.exp(-270*t)
        elif name == 'snare':
            x = .52*np.sin(TAU*(179*t + .6*(1-np.exp(-56*t))))*np.exp(-23*t)
            x += filt(filt(noise, 850, 'highpass'), 8000)*np.exp(-18*t)*.59
        elif name == 'rim':
            x = (np.sin(1220*t)+.8*np.sin(2860*t)+.4*np.sin(5920*t)+.5*noise)*np.exp(-55*t)
        else:
            cutoff = 2600 if name == 'brush' else 6200
            x = filt(noise, cutoff, 'highpass')*np.exp(-t*{'hat':56, 'open':13, 'brush':9}[name])
            if name == 'brush':
                x *= np.minimum(1, t*26)
        self.place(beat, x*np.minimum(1, t*1400)*np.minimum(1, (.54-t)*80),
                   level, pan, .03 if name == 'kick' else .16)

    def chord(self, voice, beat, keys, length, level, wet=.2, spread=.012):
        for i, key in enumerate(keys):
            self.note(voice, beat+i*spread, key, length, level, (-1)**i*(.18+.07*i), wet)

    def melody(self, bar, voice, phrase, level, wet=.35):
        for offset, key, length in phrase:
            self.note(voice, bar*4+offset, key, length, level, .09, wet)

    def render(self, slug, room, echo, cutoff=16800):
        for side in range(2):
            t = np.arange(int(RATE*room))/RATE
            ir = filt(self.rng.standard_normal(len(t)), 5300)*np.exp(-6*t/room)
            ir[:int(.018*RATE)] = 0
            ir /= np.linalg.norm(ir)
            self.mix[:, side] += signal.fftconvolve(self.send[:, side], ir)[:len(self.mix)]
        for i in range(1, 5):
            delay = round(.75*i*self.beat*RATE)
            self.mix[delay:] += self.send[:-delay, ::-1 if i % 2 else 1] * echo * .48**(i-1)
        audio = filt(filt(self.mix, 31, 'highpass'), cutoff)
        audio[:2205] *= np.linspace(0, 1, 2205)[:, None]
        audio[-2*RATE:] *= np.cos(np.linspace(0, np.pi/2, 2*RATE)[:, None])**2
        # Soft saturation and a two-pass integrated loudness match.
        audio = np.tanh(audio * (.20 / np.std(audio)))
        def loudness(samples):
            report = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ar', str(RATE),
                                     '-ac', '2', '-i', '-', '-af', 'ebur128', '-f', 'null', '-'],
                                    input=samples.astype('<f4').tobytes(), capture_output=True, check=True)
            return float(re.findall(rb'I:\s+(-?[\d.]+) LUFS', report.stderr)[-1])
        audio *= 10**((-16.5-loudness(audio))/20)
        audio = .81*np.tanh(audio/.81)
        audio *= min(10**((-16.5-loudness(audio))/20), .81/np.max(np.abs(audio)))
        target = OUTPUT / (slug + '.mp3')
        subprocess.run(['lame', '--silent', '-r', '-s', '44.1', '--little-endian', '-m', 'j',
                        '-q', '0', '-b', '160', '-', str(target)],
                       input=np.round(audio*32767).astype('<i2').tobytes(), check=True)
        print(slug, round(len(audio)/RATE, 3), target.stat().st_size, flush=True)


def sunset():
    s = Studio(104, 16, 1)
    harmony = [(45, [57, 60, 64, 71]), (41, [57, 60, 64, 65]),
               (36, [55, 60, 64, 67]), (43, [55, 59, 62, 69])]
    hook = [
        [(0, 76, .64), (.75, 72, .65), (1.5, 71, .33), (2, 69, 1.3), (3.5, 67, .38)],
        [(0, 69, .4), (.5, 72, .4), (1, 76, 1.35), (2.75, 74, .35), (3.25, 72, .54)],
        [(.5, 67, .42), (1, 72, .4), (1.5, 76, .7), (2.5, 79, 1.12)],
        [(0, 78, .4), (.5, 79, .4), (1, 74, 1.26), (2.5, 71, .62), (3.5, 72, .39)]]
    for b, j in enumerate([0, 1, 2, 3, 0, 1, 2, 3, 1, 3, 0, 2, 1, 2, 3, 0]):
        a = b*4
        root, keys = harmony[j]
        s.chord('cloud', a, keys, 3.65, .103, .38)
        if b == 15:
            s.note('bass', a, root, 2.8, .26)
            s.note('lead', a, 69, 2.2, .19, .1, .56)
            break
        for k, n in enumerate([0, 2, 1, 3, 2, 1, 3, 2]):
            s.note('poly', a+.5*k, keys[n]+12, .22, .085, (-1)**k*.47, .43)
            if b >= 1:
                s.note('bass', a+.5*k, root + (12 if k in (1, 5, 7) else 0), .38, .195 if k%2 else .25)
        if b >= 2:
            for k in range(4):
                s.drum('kick', a+k, .49)
                s.drum('open', a+k+.5, .067, .4)
            for k in [1, 3]:
                s.drum('snare', a+k, .29)
        if 4 <= b < 8 or b >= 12:
            s.melody(b, 'lead', hook[j], .208, .49)
        if b in (7, 11):
            for k in [3.25, 3.5, 3.75]:
                s.drum('snare', a+k, .13+(k-3)*.1)
        if 8 <= b <= 11:
            s.note('lead', a+.5, keys[2]+12, 2, .15, -.24, .65)
    s.render('sunset-courier', 1.7, .63)


def copper():
    s = Studio(80, 12, 2)
    chords = [(38, [53, 57, 60, 64]), (43, [53, 59, 64, 69]),
              (36, [52, 55, 59, 62]), (45, [55, 60, 64, 71])]
    theme = [[(.6, 69, .42), (1.1, 72, .33), (1.6, 76, .79), (3, 72, .58)],
             [(.1, 71, 1.14), (1.6, 69, .36), (2.1, 67, 1.43)],
             [(0, 64, .44), (.6, 67, .35), (1, 71, .55), (2.6, 74, .36), (3, 76, .69)],
             [(.1, 72, .9), (1.6, 71, .38), (2, 69, 1.2)]]
    for b, j in enumerate([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 2]):
        root, keys = chords[j]
        a = 4*b
        s.chord('keys', a+.034, keys, 2.1, .16, .29, .026)
        s.note('bass', a, root, 1.53, .22)
        if b == 11:
            s.note('chime', a+.57, 74, 2, .12, .22, .5)
            break
        s.chord('keys', a+2.58, keys[1:], .65, .094)
        s.note('bass', a+2, root+7, .47, .16)
        s.note('bass', a+3.55, root+12, .35, .12)
        if b > 0:
            for k in ([0, 1.57, 2.56] if b%2 else [0, 2, 2.78]):
                s.drum('kick', a+k, .49)
            for k in [1.048, 3.051]:
                s.drum('snare', a+k, .227)
                s.drum('rim', a+k+.008, .08)
            for k in range(4):
                s.drum('hat', a+k, .065, -.37)
                s.drum('hat', a+k+.58, .044, -.27)
        if b in (2, 3, 4, 5, 8, 9, 10):
            s.melody(b, 'keys', theme[j], .224, .44)
        if b >= 4:
            s.note('chime', a+3.57, keys[1]+12, .42, .082, -.45, .6)
    s.render('copper-miles', 1.04, .31, 7600)


def ferry():
    s = Studio(94, 14, 3)
    # Open-string voicings. The bass and treble alternate between thumb and fingers.
    chords = [[43, 50, 55, 59, 62, 67], [42, 50, 57, 62, 64, 69],
              [40, 47, 52, 55, 59, 67], [36, 48, 52, 55, 62, 67]]
    tune = [[(0, 71, 1.2), (1.5, 69, .45), (2, 67, 1.6)],
            [(.5, 66, .51), (1, 69, 1.25), (2.5, 74, .46), (3, 76, .6)],
            [(0, 79, .82), (1, 76, .86), (2, 71, .42), (2.5, 69, .5), (3, 67, .75)],
            [(.5, 64, .53), (1.5, 67, .39), (2, 72, 1.55)]]
    for b, j in enumerate([0, 1, 2, 3, 0, 1, 2, 3, 2, 1, 3, 0, 1, 0]):
        a = b*4
        c = chords[j]
        if b == 13:
            s.chord('guitar', a, c, 3.6, .24, .47, .058)
            s.note('guitar', a+1, 79, 2.5, .15, .15, .54)
            break
        for k, n in enumerate([0, 3, 2, 4, 1, 5, 3, 4] if b%2 else [0, 2, 4, 3, 1, 4, 5, 3]):
            s.note('guitar', a+.5*k+s.rng.uniform(0, .03), c[n], 1.25,
                   .29 if n < 2 else .175, -.29 if n > 1 else 0, .26)
        if b >= 2:
            s.melody(b, 'guitar', tune[j], .265, .36)
        if 4 <= b <= 11:
            for k in (0, 2.5):
                s.drum('kick', a+k, .22)
            for k in (1, 3):
                s.drum('rim', a+k+.02, .092, .17)
                s.drum('brush', a+k, .038, .47)
            s.chord('cloud', a, c[2:5], 3.1, .045, .6)
    s.render('inland-ferry', 1.36, .21)


def window():
    s = Studio(87, 12, 4)
    # Bb turnaround with a chromatic approach to each downbeat.
    changes = [
        ([34, 38, 41, 42], [50, 57, 60, 65]), ([43, 47, 41, 37], [53, 59, 62, 68]),
        ([36, 43, 46, 42], [51, 58, 62, 67]), ([41, 45, 48, 47], [51, 57, 62, 67]),
        ([46, 41, 38, 37], [50, 57, 60, 65]), ([36, 40, 43, 45], [52, 58, 62, 69]),
        ([46, 43, 38, 34], [55, 58, 62, 65]), ([39, 43, 46, 42], [55, 62, 65, 70]),
        ([43, 38, 35, 37], [53, 59, 62, 68]), ([36, 43, 39, 40], [51, 58, 62, 67]),
        ([41, 45, 48, 47], [51, 57, 62, 67]), ([46], [53, 58, 62, 69])]
    solo = [
        [(.66, 65, .32), (1, 69, .54), (1.66, 72, .22), (2, 74, 1.2)],
        [(0, 71, .5), (.66, 74, .25), (1, 77, .54), (2, 75, .6), (2.66, 74, .22), (3, 71, .62)],
        [(0, 72, .93), (1.66, 67, .29), (2, 63, .57), (3, 62, .44)],
        [(.66, 60, .29), (1, 63, .47), (1.66, 67, .26), (2, 69, .5), (3, 72, .72)],
        [(0, 70, 1.5), (2.66, 65, .3), (3, 62, .8)],
        [(.66, 64, .3), (1, 67, .52), (2, 70, .5), (2.66, 74, .24), (3, 76, .56)],
        [(0, 77, .89), (1.66, 74, .3), (2, 70, .55), (3, 67, .32)],
        [(.66, 67, .28), (1, 70, .48), (1.66, 74, .24), (2, 77, 1.14)],
        [(0, 80, .45), (.66, 77, .26), (1, 74, .46), (2, 71, 1.12)],
        [(.66, 72, .25), (1, 75, .52), (1.66, 79, .24), (2, 74, .56), (3, 72, .52)],
        [(0, 69, .51), (.66, 67, .26), (1, 65, .51), (2.66, 63, .25), (3, 60, .57)],
        [(0, 62, 1.16), (1.66, 65, .26), (2, 70, 1.44)]]
    for b, (walk, voicing) in enumerate(changes):
        a = b*4
        for k, key in enumerate(walk):
            s.note('upright', a+k, key, .88 if b < 11 else 3, .28)
        s.melody(b, 'chime', solo[b], .147, .27)
        if b == 11:
            s.chord('keys', a, voicing, 3.4, .139, .33, .065)
            break
        for k in ([.03, 2.65] if b%2 else [.68, 2, 3.68]):
            s.chord('keys', a+k, voicing, .58, .115)
        for k in range(4):
            s.drum('brush', a+k+.02, .05, -.36)
            if k%2:
                s.drum('rim', a+k+.034, .077, -.35)
                s.drum('hat', a+k+.66, .047, .4)
            s.drum('open', a+k, .043, .3)
    s.render('window-seat', 1.01, .12)


def orbit():
    s = Studio(68, 10, 5)
    chords = [(38, [54, 57, 61, 64]), (45, [52, 57, 59, 64]),
              (47, [54, 57, 62, 66]), (43, [55, 57, 62, 66])]
    for b, j in enumerate([0, 1, 2, 3, 0, 3, 2, 1, 3, 0]):
        a = b*4
        root, c = chords[j]
        s.chord('cloud', a, c, 3.8, .174, .53, .105)
        s.note('cloud', a, root, 3.85, .25, 0, .12)
        for k, n in enumerate([2, 1, 3] if b%2 else [1, 3, 2]):
            s.note('chime', a+.38+k*1.48, c[n]+12, 1.5, .087 if k else .139, (-1)**k*.36, .73)
        if 2 <= b < 9:
            s.note('keys', a+2, root+12, 1.82, .158, -.22, .36)
            s.note('cloud', a+.74, [76, 73, 74, 71][j], 2.52, .108, .16, .59)
        if b in (4, 5, 6, 7):
            for k in range(4):
                s.note('guitar', a+.5+k, c[k], .89, .094, -.22, .56)
    s.render('orbit-in-ink', 3.1, .68)


def garden():
    s = Studio(112, 16, 6)
    chords = [(40, [55, 59, 62, 66]), (36, [55, 59, 62, 64]),
              (43, [55, 59, 62, 69]), (38, [54, 57, 62, 64])]
    for b, j in enumerate([0, 0, 1, 3, 0, 1, 2, 3, 1, 2, 0, 3, 1, 2, 3, 0]):
        a = b*4
        root, c = chords[j]
        if b == 15:
            s.chord('keys', a, c, 3.06, .197, .59, .068)
            s.note('bass', a, root, 1.5, .21)
            s.note('chime', a+.75, 76, 2, .135, .29, .7)
            break
        for k, n in zip([0, .75, 1.5, 2.5, 3, 3.75], [2, 1, 3, 0, 1, 2]):
            s.note('poly', a+k, c[n]+12, .16, .143, .42 if n%2 else -.42, .65)
        if b >= 2:
            for k, interval in zip([.48, 1.52, 2.48, 3.48], [0, 12, 0, 7]):
                s.note('bass', a+k, root+interval, .42, .269)
        if b not in (0, 8, 9):
            for k in range(4):
                s.drum('kick', a+k, .55)
                s.drum('hat', a+k+.26, .06, -.54)
                s.drum('open', a+k+.5, .083, .37)
                if k%2:
                    s.drum('snare', a+k+.01, .228)
        if b in (3, 7, 11, 14):
            for k in (3.25, 3.75):
                s.drum('rim', a+k, .13, .22)
        if b >= 4:
            for k in [.53, 2.51]:
                s.chord('poly', a+k, c, .61, .096)
        if b >= 8:
            s.chord('cloud', a, c, 3.42, .106, .45)
            s.melody(b, 'chime', [(0, c[3]+12, 1.4), (1.75, c[1]+12, .62),
                                  (3, c[2]+12, .68)], .126, .38)
    s.render('signal-garden', 1.49, .57)


if __name__ == '__main__':
    OUTPUT.mkdir(exist_ok=True)
    for arrangement in (sunset, copper, ferry, window, orbit, garden):
        arrangement()
