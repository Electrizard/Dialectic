# Dialectic brand files

The icon: a black hole with a lit rim, crossed by a line between two points (the two sides of a
debate). Everything here was made from `source/icon-original-black.png`.

## Sources

| File | What it is |
| --- | --- |
| `source/icon-original-black.png` | The original icon on black, 1254 px. **The master: everything below comes from this.** |
| `source/icon-original-transparent-fringed.png` | The original transparent export. Not used: its glow has yellow and red fringes. |

## Made from the source

| File | What it is | Made by |
| --- | --- | --- |
| `icon-transparent.png` | Transparent version, 1254 px. The light became transparency; the hole and the lit crescent stay solid black, so it still reads as a black hole on light backgrounds. | `scripts/make-transparent.mjs` |
| `icon-transparent-square.png` | The same, cropped to a 1000 px square around the artwork. | `scripts/make-transparent.mjs` |
| `icon-round-badge-512.png` | The artwork inside a black circle with room around the dots: the browser tab icon. | `scripts/make-round-badge.mjs` |

## Used by the site (`public/`)

| File | Where it shows | Made from |
| --- | --- | --- |
| `favicon.ico` (16, 32, 48 px) | Browser tab | `icon-round-badge-512.png`, by `scripts/make-favicon.mjs` |
| `brand-mark.png` (96 px, shown at 34 px) | Beside "Dialectic" in the top bars and the error page | `icon-transparent-square.png`, by `scripts/make-brand-mark.mjs` |
| `apple-touch-icon.png` (180 px) | iPhone and iPad home screen | the source on black, by `scripts/make-icons-and-preview.mjs` |
| `icon-192.png`, `icon-512.png` | Android home screen and installed app (`site.webmanifest`) | the same |
| `icon-maskable-512.png` | Android adaptive icon (extra margin so any mask shape keeps the artwork) | the same |
| `og-image.png` (1200×630) | Link previews (iMessage, Discord, Slack, X...) | the source, "Dialectic" in Cormorant Garamond and the description line in IBM Plex Sans, by `scripts/make-icons-and-preview.mjs` |

Phones need square, opaque home-screen icons, so those keep the black square; the tab icon is round
so it doesn't sit on the tab as a black box.

## Making them again

The scripts drive headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`) and
draw with canvas. They expect a working folder laid out like this (copy the files in first):

```
work/
  icon-black.png              <- source/icon-original-black.png
  CormorantGaramond.woff2     <- public/fonts/ (for the link preview)
  IBMPlexSans.woff2           <- public/fonts/
  out/                        <- results appear here
```

Then, from the `brand/scripts` folder:

```sh
node make-icons-and-preview.mjs <work> <work>/out   # favicon (old square), phone icons, og-image
node make-transparent.mjs <work>                    # out/transparent-full.png, -crop.png
node make-brand-mark.mjs <work> 96 <public>/brand-mark.png
node make-round-badge.mjs <work>                    # out/badge-inset.png (the round tab icon)
node make-favicon.mjs <work>                        # out/favicon-round.ico (copy to public/favicon.ico)
```

The description line in the link preview is in `make-icons-and-preview.mjs` (`DESC`); see the
roadmap item "Revisit the description line" for everywhere else it appears.
