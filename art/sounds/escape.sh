#!/bin/sh
# The smoke canister's hiss (#952): gas through a small hole is noise, so this one is made, not recorded. Run from the repo root.
ffmpeg -y -loglevel error -f lavfi -i "anoisesrc=color=white:duration=5:sample_rate=44100:seed=7" \
  -af "highpass=f=1400,lowpass=f=8500,tremolo=f=9:d=0.18,equalizer=f=3600:width_type=q:w=1.2:g=6,afade=t=in:d=0.06,afade=t=out:st=1.2:d=3.8:curve=exp,volume=0.5" \
  -c:a libvorbis -q:a 4 src/assets/sounds/escape/hiss.ogg
