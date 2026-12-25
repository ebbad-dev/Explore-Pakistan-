# PDF font assets (not supplied)

The static Noto font files are included. Without them, and by default, enquiry summary
PDFs use built-in Helvetica and **refuse** (HTTP 422) any text outside WinAnsi,
including all Urdu and Arabic script.

The code for mixed-direction text is in `server/src/services/pdf/`
(`unicodeSupport.js`, `bidiLayout.js`). The font-dependent automated tests were run against the supplied static fonts.

## Files to add to this directory

Static (not variable) TrueType files from the official Noto releases
(<https://github.com/notofonts>), with their licence:

| File | Purpose |
|---|---|
| `NotoSans-Regular.ttf` | Latin, including `Ä`, `á¸¤` |
| `NotoSans-Bold.ttf` | Latin labels and headings |
| `NotoNaskhArabic-Regular.ttf` | Urdu/Arabic body text |
| `NotoNaskhArabic-Bold.ttf` | Urdu/Arabic labels and headings |
| `OFL.txt` | SIL Open Font License 1.1, as shipped with those files |

Record the download source, version and SHA-256 of each file here when adding
them. Check that the deployment build includes this directory.

## Enabling

1. `npm install` in `server/` (adds `bidi-js` 1.0.3 and `fontkit` 2.0.4; check
   with `npm ls fontkit` that `pdfkit` shares the same copy).
2. Add the files above.
3. Run `npm test`. The font tests in `tests/summaryPdf.unicode.test.js` must run,
   not skip.
4. Complete the quality gate below.
5. Set `PDF_UNICODE_TEXT=enabled`.

The switch is separate from the files so that adding fonts cannot release
unreviewed output.

## Quality gate (all unverified)

Render samples and have a fluent Urdu reader check:

1. Joining, ligatures and mark placement.
2. Right-to-left and mixed ordering: English names, numbers, Urdu digits,
   punctuation, emails and URLs, including across wrapped lines.
3. Brackets face the right way. The layout mirrors them itself; if the font or
   shaper also mirrors, they will appear reversed.
4. Word order inside an Urdu phrase. The layout relies on `fontkit` reversing
   any piece that contains Arabic-script characters.
5. Latin and Arabic baselines line up.
6. Text extraction, copy-paste and screen-reader order. Affected blocks carry
   the logical text as `ActualText`, which not every reader honours.
7. Product sign-off on Naskh. Urdu readers usually expect Nastaliq.

## Layout

WinAnsi strings are drawn exactly as before. Only strings that need it use the
Noto fonts. A paragraph whose first strong character is right-to-left is
right-aligned. Headings and field labels stay in English; no Urdu translations
were added.

## Asset provenance

Retrieved on 2026-12-23 from https://github.com/notofonts/noto-fonts/tree/main/hinted/ttf (official static hinted TrueType files); license from repository LICENSE. Hashes identify the exact pinned assets:
- NotoNaskhArabic-Bold.ttf: 7432f2350487d9f784b47a24526d9fc48f2712bb6c2ff602898b104b0c26ee80
- NotoNaskhArabic-Regular.ttf: 2f4b88e6ee50fa82c617e2d1d4ba18281cb1c6cd71c3af3ec64970c23995db4b
- NotoSans-Bold.ttf: c976e4b1b99edc88775377fcc21692ca4bfa46b6d6ca6522bfda505b28ff9d6a
- NotoSans-Regular.ttf: b85c38ecea8a7cfb39c24e395a4007474fa5a4fc864f6ee33309eb4948d232d5
- OFL.txt: 0dab92d0544f7b233403f14b84a663bdbfa746982eda629e7f4f9ffe1b036feb
