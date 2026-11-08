# PDF Studio

PDF Studio is a client-side PDF viewer and organizer built with React, Vite, Tailwind CSS, PDF.js, and `pdf-lib`. Files are processed locally in your browser.

## Requirements

- Node.js 20.16 or newer
- npm

## Install and run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`). Create a production build with `npm run build`, or preview it with `npm run preview`.

## Features

- Open PDF files using the file picker or drag and drop.
- Preview page thumbnails and navigate pages with previous/next, direct page selection, and zoom controls.
- Fill interactive text, checkbox, radio, and selection fields in PDF forms; supported fields remain interactive in the exported PDF. For non-interactive PDFs, place text that can be moved and resized or an X mark on the page; these edits are included in the exported PDF.
- Reorder pages by dragging thumbnails and remove individual pages.
- Add blank pages or insert pages from another PDF before the currently selected page.
- Append additional PDFs to merge them with the current document.
- Open password-protected PDFs by entering their password. The supplied password is checked before the file is decrypted locally for editing; exporting without a password is available only after successful verification.
- Protect an exported PDF with a new password. The app uses AES-256 encryption and does not store passwords.
- Export the edited document as a PDF.
- Switch between light and dark themes.

PDFs are rendered locally by PDF.js, assembled by `pdf-lib`, and password operations use qpdf compiled to WebAssembly. No files are uploaded to a server.
