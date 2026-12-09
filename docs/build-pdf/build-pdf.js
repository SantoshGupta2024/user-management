const fs = require('fs');
const path = require('path');
const { Marked } = require('marked');
const hljs = require('highlight.js');
const puppeteer = require('puppeteer-core');

const DOCS_DIR = path.resolve(__dirname, '..');
const SOURCE_MD = path.join(DOCS_DIR, 'USER-MANAGEMENT-GUIDE.md');
const OUT_DIR = path.join(__dirname, 'out');
const OUT_HTML = path.join(OUT_DIR, 'guide.html');
const OUT_PDF = path.join(DOCS_DIR, 'User-Management-Guide.pdf');
const MERMAID_JS = path.join(__dirname, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js');
const HLJS_CSS = path.join(__dirname, 'node_modules', 'highlight.js', 'styles', 'github.css');

const BROWSER_CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
];

function findBrowser() {
  const found = BROWSER_CANDIDATES.find(p => p && fs.existsSync(p));
  if (!found) {
    throw new Error('No Edge/Chrome found. Set BROWSER_PATH to a Chromium-based browser executable.');
  }
  return found;
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function slugify(text, used) {
  let slug = text.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
  let candidate = slug;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${slug}-${n++}`;
  }
  used.add(candidate);
  return candidate;
}

function renderMarkdown(markdown) {
  const toc = [];
  const usedSlugs = new Set();
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth, text }) {
        const html = this.parser.parseInline(tokens);
        const id = slugify(text, usedSlugs);
        if (depth <= 2) {
          toc.push({ depth, id, html });
        }
        const cls = depth === 1 ? ' class="chapter"' : '';
        return `<h${depth} id="${id}"${cls}>${html}</h${depth}>\n`;
      },
      code({ text, lang }) {
        const language = (lang || '').trim().split(/\s+/)[0];
        if (language === 'mermaid') {
          return `<div class="diagram"><pre class="mermaid" data-source="${escapeHtml(text)}">${escapeHtml(text)}</pre></div>\n`;
        }
        const highlighted = language && hljs.getLanguage(language)
          ? hljs.highlight(text, { language, ignoreIllegals: true }).value
          : escapeHtml(text);
        return `<pre class="code"><code class="hljs language-${escapeHtml(language || 'text')}">${highlighted}</code></pre>\n`;
      }
    }
  });
  const body = marked.parse(markdown);
  return { body, toc };
}

function buildToc(toc) {
  const items = toc.map(entry => {
    const cls = entry.depth === 1 ? 'toc-chapter' : 'toc-section';
    return `<li class="${cls}"><a href="#${entry.id}">${entry.html}</a></li>`;
  });
  return `<section class="toc"><h1 class="toc-title">Table of Contents</h1><ul>${items.join('\n')}</ul></section>`;
}

function buildHtml(body, toc) {
  const hljsCss = fs.readFileSync(HLJS_CSS, 'utf8');
  const mermaidUrl = 'file:///' + MERMAID_JS.replace(/\\/g, '/');
  const today = new Date().toISOString().slice(0, 10);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>User Management - Angular + Spring Boot Guide</title>
<style>
${hljsCss}
@page { size: A4; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Arial, sans-serif; font-size: 10.5pt; line-height: 1.5; color: #1f2328; margin: 0; }
h1, h2, h3, h4 { color: #0b3d6b; line-height: 1.25; page-break-after: avoid; break-after: avoid; }
h1 { font-size: 22pt; border-bottom: 3px solid #0b3d6b; padding-bottom: 6px; margin-top: 0; }
h1.chapter { page-break-before: always; break-before: page; }
h2 { font-size: 15pt; border-bottom: 1px solid #d0d7de; padding-bottom: 3px; margin-top: 22px; }
h3 { font-size: 12.5pt; margin-top: 18px; }
h4 { font-size: 11pt; }
p, li { orphans: 3; widows: 3; }
a { color: #0969da; text-decoration: none; }
code { font-family: Consolas, "Cascadia Mono", monospace; font-size: 9pt; background: #f2f4f7; padding: 1px 4px; border-radius: 3px; }
pre.code { background: #f6f8fa; border: 1px solid #d0d7de; border-radius: 6px; padding: 10px 12px; overflow: hidden;
  white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; break-inside: avoid; }
pre.code code { background: none; padding: 0; font-size: 8.6pt; line-height: 1.4; }
pre.diagram-fallback { background: #fffbe6; border: 1px dashed #d4a72c; padding: 10px; white-space: pre-wrap; font-size: 8.5pt; }
table { border-collapse: collapse; width: 100%; margin: 10px 0; font-size: 9pt; page-break-inside: auto; }
tr { page-break-inside: avoid; break-inside: avoid; }
th, td { border: 1px solid #d0d7de; padding: 5px 7px; vertical-align: top; text-align: left; }
th { background: #eaf1f8; }
tr:nth-child(even) td { background: #fafbfc; }
blockquote { border-left: 4px solid #0b3d6b; background: #f0f6fc; margin: 10px 0; padding: 6px 12px; color: #24292f; }
.diagram { text-align: center; margin: 12px 0; page-break-inside: avoid; break-inside: avoid; }
.diagram svg { max-width: 100%; height: auto; }
pre.mermaid { background: none; border: none; }
.cover { height: 260mm; display: flex; flex-direction: column; justify-content: center; text-align: center; page-break-after: always; break-after: page; }
.cover .title { font-size: 34pt; font-weight: 700; color: #0b3d6b; margin-bottom: 8px; }
.cover .subtitle { font-size: 16pt; color: #57606a; margin-bottom: 40px; }
.cover .stack { font-size: 11pt; color: #24292f; line-height: 1.9; }
.cover .date { margin-top: 60px; color: #8c959f; font-size: 10pt; }
.toc { page-break-after: always; break-after: page; }
.toc ul { list-style: none; padding-left: 0; }
.toc li.toc-chapter { font-weight: 600; margin-top: 8px; font-size: 11pt; }
.toc li.toc-section { padding-left: 18px; font-size: 9.5pt; }
</style>
</head>
<body>
<section class="cover">
  <div class="title">User Management</div>
  <div class="subtitle">Angular + Spring Boot in one deployable &mdash; a hands-on learning guide</div>
  <div class="stack">
    Spring Boot 3.4 &middot; Spring Security 6 (session + CSRF) &middot; Spring Data JPA &middot; H2<br>
    Angular 19 (standalone components, signals, reactive forms)<br>
    One executable WAR &middot; embedded Tomcat or standalone Tomcat 10.1
  </div>
  <div class="date">Generated ${today}</div>
</section>
${buildToc(toc)}
<main>
${body}
</main>
<script src="${mermaidUrl}"></script>
<script>
(async function () {
  try {
    mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'loose',
      flowchart: { useMaxWidth: true, htmlLabels: true }, sequence: { useMaxWidth: true, mirrorActors: false } });
    await mermaid.run({ querySelector: 'pre.mermaid', suppressErrors: true });
  } catch (e) {
    console.error('mermaid failed', e);
  }
  window.__mermaidDone = true;
})();
</script>
</body>
</html>`;
}

async function renderPdf(htmlPath) {
  const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: true });
  try {
    const page = await browser.newPage();
    await page.goto('file:///' + htmlPath.replace(/\\/g, '/'), { waitUntil: 'load' });
    await page.waitForFunction('window.__mermaidDone === true', { timeout: 60000 }).catch(() => {});
    const stats = await page.evaluate(() => {
      const blocks = Array.from(document.querySelectorAll('pre.mermaid'));
      let rendered = 0;
      let fallback = 0;
      for (const block of blocks) {
        const svg = block.querySelector('svg');
        const isError = !svg || svg.getAttribute('aria-roledescription') === 'error' ||
          (svg.textContent || '').includes('Syntax error');
        if (isError) {
          const pre = document.createElement('pre');
          pre.className = 'diagram-fallback';
          pre.textContent = 'Diagram (text form):\n\n' + block.getAttribute('data-source');
          block.replaceWith(pre);
          fallback++;
        } else {
          rendered++;
        }
      }
      return { total: blocks.length, rendered, fallback };
    });
    const pdf = await page.pdf({
      path: OUT_PDF,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#888;">' +
        'User Management Guide &mdash; page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
      margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' }
    });
    return { stats, pdf };
  } finally {
    await browser.close();
  }
}

function countPages(buffer) {
  const text = Buffer.from(buffer).toString('latin1');
  const matches = text.match(/\/Type\s*\/Page(?!s)/g);
  return matches ? matches.length : 0;
}

(async () => {
  const markdown = fs.readFileSync(SOURCE_MD, 'utf8');
  const { body, toc } = renderMarkdown(markdown);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_HTML, buildHtml(body, toc));
  console.log('HTML written: ' + OUT_HTML);

  const { stats, pdf } = await renderPdf(OUT_HTML);
  const pages = countPages(pdf);
  console.log(`Diagrams: ${stats.total} total, ${stats.rendered} rendered as SVG, ${stats.fallback} shown as text fallback`);
  console.log(`PDF written: ${OUT_PDF} (${(pdf.length / 1024).toFixed(0)} KB, ${pages} pages)`);
  if (pages === 0) {
    process.exit(1);
  }
})().catch(err => {
  console.error(err);
  process.exit(1);
});
