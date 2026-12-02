# Transformer

An in-browser video editor and document toolkit, in an editorial paper-and-ink design. Everything runs locally; files never leave the device.

## Video
- Clips, still images and gradient backgrounds on one timeline, with zoom/pan motion, fades and clip transform
- Transitions: crossfade, dips, pushes, wipes, zoom
- Layer track for picture-in-picture (move, resize, rotate on the preview) with green-screen / chroma-key removal and an eyedropper
- Overlays: animated text (6 typefaces), shapes and image stickers; drag, resize and rotate on the preview
- Library: media bin, voiceover recording, .srt caption import; music with waveforms and fades
- Export at 720p/1080p, 24/30/60 fps
- Undo/redo, duplicate
- Multi-clip timeline: add, trim (drag clip edges), split (S), reorder (drag), delete
- Text overlays (plain, outline, box) and music tracks, positioned on the timeline
- Looks, colour grade, airbrush glow, vignette, per-clip speed and volume, mirror
- Canvas formats: 16:9, 9:16, 1:1, 4:5
- Export to MP4 (Chrome, Edge, Safari) or WebM. Speed, text, music and grade are baked in.
  Export renders in real time, so keep the tab open and visible.

## Photos
- Looks and colour grade (temperature, tint, highlights, shadows, fade, sharpen, grain)
- Crop, rotate, flip
- Retouch: remove object, clone, smooth, eraser, magic erase, with undo
- Export JPG/PNG/WebP, or send to the video Studio

## Documents
- PDF viewer with page thumbnails
- Edit: merge, split to pages, keep/delete pages, rotate, reverse, page numbers, watermark
- Word to PDF (via print), HTML or text
- Images: combine into a PDF, convert between PNG, JPG and WebP
- Convert PDF to InDesign (.idml, live text frames), Word (.docx), text, or page images

## Run
```
npm install
npm run dev
```

## Known limits
- IDML contains text frames only (no images or vector art) and has not been opened in InDesign yet.
- PDF to Word/IDML needs selectable text; scanned PDFs need OCR first.
- Firefox cannot record MP4 directly and falls back to WebM.

## Pages
`#/` landing, `#/studio` video, `#/photos` photos, `#/documents` documents, `#/story` what it is and does.

## Accessibility
- Studio uses a dark theme; the rest of the app is light. Both meet WCAG AA text contrast.
- **Reading** menu (top right): text size, an easy-to-read typeface (Atkinson Hyperlegible), roomy spacing and high contrast. Saved on the device.
- Body copy is plain sans-serif at 16-18 px with a 60-64 character line length. Respects reduced-motion settings. Keyboard focus is always visible, with a skip link.

## Deploy to GitHub Pages
The site is fully static, so GitHub Pages can host it. The workflow in `.github/workflows/deploy.yml` builds and publishes on every push to `main`, using the repo name as the base path.

1. Create a **public** repo on GitHub (free Pages needs a public repo).
2. Add it as a remote and push: `git remote add origin https://github.com/<you>/<repo>.git`, then `git push -u origin main`.
3. In the repo, open **Settings > Pages** and set **Source** to **GitHub Actions**.
4. After the workflow finishes, the site is at `https://<you>.github.io/<repo>/`.

To test a subpath build locally: `VITE_BASE=/my-repo/ npm run build && VITE_BASE=/my-repo/ npx vite preview`.

## Self-contained
Fonts are bundled (`src/fonts.ts`, via `@fontsource`), so the site makes no requests to Google or any other third party. Files you open never leave your device.
