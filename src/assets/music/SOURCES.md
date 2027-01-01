"Machine yard", written in code for this game (`tools/music`). It uses no recordings. `node tools/music/build.cjs` makes these files again; it needs ffmpeg.
Each file starts with the loop's last 0.2 s and ends with its first 0.2 s, because MP3 adds silence at the edges. `src/platform/music.ts` cuts the loop out of the middle.
