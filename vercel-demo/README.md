# Vaidh full public Vercel demo

This static site uses a browser-based implementation of Vaidh's app flows and trained-model inference. It includes the 244-document legal corpus, all ten queries, all supplied synthetic client documents, meeting transcripts/spans, trained model weights, predictions/metrics and checked pairs.

**Live deployment:** [https://vaidh-legal-research.vercel.app/](https://vaidh-legal-research.vercel.app/)
**Download the complete project:** [Vaidh_code.zip](https://vaidh-legal-research.vercel.app/Vaidh_code.zip)

**Public-data warning:** anyone can download every file in `public/`; there is no authentication. These are fictional assessment records. Never add real or confidential client data.

## Export the complete synthetic bundle

From the project root:

```powershell
python scripts\export_vercel_demo.py
```

The export script verifies corpus/query counts and writes the expected assets into `public/`.

## Preview locally

From this directory:

```powershell
python -m http.server 4173
```

Open `http://localhost:4173`.

## Deploy

From this directory, after authenticating the Vercel CLI:

```powershell
vercel
vercel --prod
```

The site is static and runs retrieval/model inference in the browser. The OCR page uses Tesseract.js and downloads the required language model on demand. It has no authentication and must not accept real client data.
