# Every Pixel a Letter

[![The trailer: letters pull back into a portrait, then the sliders add detail and color](docs/trailer.webp)](https://quentin-drucker.github.io/every-pixel-a-letter/trailer.mp4)

**[Open it](https://quentin-drucker.github.io/every-pixel-a-letter/)**. Take or upload a photo of anything and get it back typed in colored letters. Photos never leave your device.

## What you can do

![The same portrait going from a few large letters to something close to the original painting](docs/detail.webp)

- **Detail:** 24 to 520 letters across. All the way up with heavy density, it is hard to tell from a photo.
- **Density:** thin, airy type to heavy type whose ink soaks into the paper.
- **Inks:** one color, two, up to full color. With 8 or fewer, click a color on the ribbon to change it.
- Pick the typeface, the characters (even your own word) and the paper.
- Zoom in to read the letters, compare with the photo, save a PNG or copy plain text.

| | Computer | Phone |
|---|---|---|
| Zoom | scroll, or `+` and `-` | pinch |
| Move | drag, or arrow keys | drag |
| Fit | double-click, or `0` | Fit button |
| Add a photo | upload, camera, drop or paste | upload or camera |

## How it works

- Each letter is matched to its patch of the photo at six points, so its **shape** follows edges, not only its darkness ([src/ascii.js](src/ascii.js)).
- Inks are chosen the way a print shop would: the few colors that, thinned by the paper showing through, reproduce the photo best.
- Letters come in only a few weights, so the ink makes up the difference: stronger where a letter is too light, softer where it is too heavy. That keeps skin and sky smooth.
- One WebGL shader draws every letter, so it stays sharp at any zoom and keeps up with live camera video ([src/press.js](src/press.js)).

## Run it

```
npm install
npm run dev
npm test
```

## Sample pictures

*Girl with a Pearl Earring* (Vermeer), *The Starry Night* (Van Gogh), *The Great Wave* (Hokusai) and *Mona Lisa* (Leonardo) are in the public domain.
