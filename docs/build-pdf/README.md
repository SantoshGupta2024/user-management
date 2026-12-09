# build-pdf

Regenerates `../User-Management-Guide.pdf` from `../USER-MANAGEMENT-GUIDE.md`: run `npm install` once, then `node build-pdf.js`.

How it works: `marked` converts Markdown to HTML (cover page, table of contents, highlight.js code colouring, page break before each chapter), headless Edge/Chrome (driven by `puppeteer-core`, no browser download) loads it, `mermaid` renders every ` ```mermaid ` block to SVG, any diagram that fails is replaced by its text source, and the page is printed to A4 PDF with page numbers. The intermediate HTML is kept in `out/guide.html`. Set `BROWSER_PATH` to use a non-standard browser location.
