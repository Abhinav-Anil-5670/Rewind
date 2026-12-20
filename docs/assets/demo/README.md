# Rewind browser demo recordings

All six compositions and stereo masters were made for this website from new note sequences and synthesized sounds. Artist and album names are fictional. The tracks are instrumental. The separate sample verse comes from the original website demo.

| Track | Artist / album | Arrangement |
| --- | --- | --- |
| [Sunset Courier](audio/sunset-courier.mp3) | Nila Kite / Dune Telegraph | 104 BPM synthwave. Pulsed bass, detuned arpeggio and a returning lead over four chords. |
| [Copper Miles](audio/copper-miles.mp3) | Nila Kite / Dune Telegraph | 80 BPM lo-fi. Swung electric piano, extended chords, soft snare and filtered highs. |
| [Inland Ferry](audio/inland-ferry.mp3) | June Meridian / Paper Tides | 94 BPM acoustic instrumental. Alternating thumb pattern, inharmonic string partials, pick transients and a second plucked melody. |
| [Window Seat](audio/window-seat.mp3) | June Meridian / Paper Tides | 87 BPM jazz instrumental. Walking bass, syncopated keys, brushed percussion and a mallet solo. |
| [Orbit in Ink](audio/orbit-in-ink.mp3) | Lumen Fold / Night Bearings | 68 BPM ambient. Slowly detuned pads, FM bells and stereo echoes. |
| [Signal Garden](audio/signal-garden.mp3) | Lumen Fold / Night Bearings | 112 BPM electronic. Offbeat bass, plucked synth, percussion break and layered final refrain. |

## Offline rendering

[compose.py](compose.py) contains the scores and instrument models. It uses seeded noise, envelopes, panning, convolution reverb, delays, soft saturation and loudness matching. No sampled instruments, commercial recordings, vocal models, music services or external sound packs were used. The wheel click is a separate short synthesized mechanical transient made in the browser.

To regenerate the MP3s, run `python3 docs/assets/demo/compose.py` from the repository root with NumPy, SciPy, FFmpeg and LAME available. This overwrites the six masters. The original render used Python 3.13, NumPy 2.3.3, SciPy 1.17.0, FFmpeg 4.4 for EBU R128 metering and LAME 3.100 for 160 kb/s joint stereo MP3 at 44.1 kHz. Encoder and library versions can affect output. No rendering tools ship in the player.

[The catalog](library.js) records the track IDs, metadata and decoded durations. The three 512 px PNGs are Chromium captures of the existing geometric gradients in [demo.css](../../styles/demo.css), without the display rotation or shadow, for browser media metadata.

## Rights and publication

The repository MIT terms cover the software. No separate license has been assigned here to the compositions, recordings or artwork. The rendering tools are not bundled. No third-party sample credits or recording permissions were used. Retain the existing project notices. Before publishing, the project owner should confirm ownership and specify intended permission, attribution and redistribution terms for these assets. Do not assume standalone reuse rights from the software license. This inventory does not resolve historical application asset or licensing questions.
