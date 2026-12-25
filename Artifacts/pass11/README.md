# Pass 11: clickable rental decision demo

This static, local-only demo presents the two fictional Pass 10 cases in RentPilot's navy, off-white, and evergreen visual style. It is separate from the Next.js app: no route, API, account, upload, external asset, AI call, public-record lookup, or persistence was added. Sora and Inter are named in the font stack when installed locally; system fonts are used otherwise, with no runtime font request.

## Run

From the repository root:

```sh
python3 Artifacts/pass11/build_data.py
python3 -m http.server 8765 --directory Artifacts/pass11
```

Open `http://localhost:8765`. Select Apartment A or Sublet B, then select a comparison row to view exact quotes highlighted in the three sources. The browser data is generated from `Artifacts/pass10/fixtures.json` and `Artifacts/pass10/demo_results.json`; `build_data.py` checks that every evidence quote appears verbatim in its source.

On macOS with Google Chrome installed, `node Artifacts/pass11/smoke_test.mjs` checks both scenarios, the rejected unsupported values, keyboard focus after selection, and horizontal overflow at desktop and mobile widths. It does not create image files.

“Terms agree” means only that the supplied text matches. It is not a property, owner, legal, or payment assessment. The lease inputs are excerpts, so missing terms remain open questions. The subtotal is shown only when rent, deposit, and application fee agree across supplied text. It is not a complete amount due.

The demo is an answer key for usability testing, not a general document parser. No real renter material should be entered or uploaded.
