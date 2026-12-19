import {
  access,
  cp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import less from 'less';
import { marked } from 'marked';
import { parse as parseYaml } from 'yaml';

import { createQrMatrix, qrPng, qrSvg } from './qr.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'source');
const OUTPUT = path.join(ROOT, 'public');
const SITE_URL = 'https://nijialin.com';
const SITE_TITLE = '忍者工坊';
const GA_ID = 'G-FYYPR3Z2K3';
const POSTS_PER_PAGE = 10;

marked.use({ gfm: true });

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseDocument(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { attributes: {}, body: source };
  return { attributes: parseYaml(match[1]) ?? {}, body: match[2] };
}

function values(value) {
  if (Array.isArray(value)) return value.map(String);
  return value ? [String(value)] : [];
}

export function taxonomySlug(value) {
  const slug = String(value).trim().replace(/[\\/]+/g, '-');
  if (!slug || slug === '.' || slug === '..') throw new Error(`invalid taxonomy: ${value}`);
  return slug;
}

function formatDate(date) {
  return date.slice(0, 10);
}

export function createPost(filename, source) {
  const { attributes, body } = parseDocument(source);
  const date = String(attributes.date ?? '').slice(0, 19);
  if (!attributes.title || !/^\d{4}-\d{2}-\d{2}/.test(date)) {
    throw new Error(`${filename} requires title and date front matter`);
  }

  const [year, month, day] = date.slice(0, 10).split('-');
  const slug = path.basename(filename, path.extname(filename));
  const [excerpt] = body.split(/\s*<!--\s*more\s*-->\s*/i);

  return {
    title: String(attributes.title),
    date,
    displayDate: formatDate(date),
    tags: values(attributes.tags),
    category: values(attributes.categories)[0] ?? '',
    url: `/${year}/${month}/${day}/${slug}/`,
    body: body.replace(/<!--\s*more\s*-->/gi, ''),
    excerpt
  };
}

export function renderMarkdown(markdown) {
  return marked.parse(markdown)
    .replace(
      /<img(?![^>]*\bloading=)([^>]*)>/gi,
      '<img loading="lazy" decoding="async"$1>'
    )
    .replace(/<h([1-6])>([\s\S]*?)<\/h\1>/gi, (_, depth, content) => {
      const id = content
        .replace(/<[^>]+>/g, '')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~]/g, '');
      return `<h${depth} id="${escapeHtml(id)}">${content}</h${depth}>`;
    });
}

export function summarizeMarkdown(markdown, length = 160) {
  return renderMarkdown(markdown)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(?:h[1-6]|p|li|blockquote)>|<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, length);
}

export function createSearchIndex(posts) {
  return posts.map(post => ({
    title: post.title,
    url: post.url,
    date: post.displayDate,
    category: post.category,
    tags: post.tags,
    text: summarizeMarkdown(post.body, 2000)
  }));
}

export function renderHomeSearch() {
  return `<form class="home-search" action="/search/" method="get" role="search">
    <label for="home-search-input" class="home-search__label">搜尋文章</label>
    <div class="home-search__wrap">
      <input id="home-search-input" class="home-search__input" name="q" type="search" placeholder="搜尋文章、標籤或分類" autocomplete="off" spellcheck="false">
      <button class="home-search__btn" type="submit" aria-label="送出搜尋">
        <svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="17" y1="17" x2="22" y2="22"/></svg>
      </button>
    </div>
  </form>`;
}

function analytics() {
  return `<script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${GA_ID}');</script>`;
}

// `bare` drops the blog header/footer so a page (the business card) can own the whole screen.
// `head` is extra markup for <head>, e.g. Open Graph tags.
export function renderLayout({ title, content, description = 'You are what you do.', canonical = '/', bare = false, head = '' }) {
  const pageTitle = title === SITE_TITLE ? SITE_TITLE : `${escapeHtml(title)} | ${SITE_TITLE}`;
  const header = bare ? '' : `
  <header class="site-header">
    <a class="brand" href="/">${SITE_TITLE}<small>You are what you do.</small></a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">選單</button>
    <nav id="site-nav" aria-label="主要導覽">
      <a href="/">首頁</a><a href="/archives/">歸檔</a><a href="/tags/">標籤</a><a href="/categories/">分類</a><a href="/search/">搜尋</a><a href="/about/">關於</a><a href="/card/">名片</a>
    </nav>
  </header>`;
  const footer = bare ? '' : `
  <footer>© ${new Date().getFullYear()} NiJia Lin</footer>`;
  return `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="description" content="${escapeHtml(description)}">
  <title>${pageTitle}</title>
  <link rel="canonical" href="${SITE_URL}${canonical}">
  <link rel="icon" href="/images/favicon-32x32-next.png">
  <link rel="stylesheet" href="/assets/main.css">${head ? `\n  ${head}` : ''}
  ${analytics()}
</head>
<body${bare ? ' class="bare"' : ''}>
  <a class="skip-link" href="#content">跳到主要內容</a>${header}
  <main id="content" class="content">${content}</main>${footer}
  <script src="/assets/main.js" defer></script>
</body>
</html>`;
}

function safeUrl(url = '') {
  const value = String(url).trim();
  return /^(https?:\/\/|\/(?!\/))/.test(value) ? value : '#';
}

export function lineAddFriendUrl(lineId) {
  return `https://line.me/ti/p/~${encodeURIComponent(lineId)}`;
}

export function cardDescription(attributes) {
  const contact = attributes.line_id ? `LINE ID：${attributes.line_id}` : '';
  return [`${attributes.role} @ ${attributes.company}`, contact].filter(Boolean).join('。');
}

export function renderCardHead(attributes, description) {
  return [
    ['og:type', 'profile'],
    ['og:title', `${attributes.name}｜${attributes.role} @ ${attributes.company}`],
    ['og:description', description],
    ['og:url', `${SITE_URL}/card/`]
  ].map(([property, content]) =>
    `<meta property="${property}" content="${escapeHtml(content)}">`
  ).join('\n  ');
}

const CARD_URL = `${SITE_URL}/card/`;
const CARD_QR_PNG = '/card/qr.png';

// `qr` in the card front matter: empty = generate one, a path = the owner's own image, false = none.
export function cardUsesGeneratedQr(attributes) {
  return !attributes.qr && attributes.qr !== false;
}

// What the generated QR code opens: the card page, unless `qr_url` points elsewhere.
export function cardQrTarget(attributes) {
  const value = String(attributes.qr_url ?? '').trim();
  return /^https?:\/\//.test(value) ? value : CARD_URL;
}

// Up to two initials for the decorative watermark: "NiJia Lin" -> "NL".
export function cardInitials(name) {
  return String(name).split(/\s+/).filter(Boolean).slice(0, 2).map(word => [...word][0].toUpperCase()).join('');
}

export function renderCardQrPng(attributes) {
  return qrPng(createQrMatrix(cardQrTarget(attributes)));
}

const SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
// Speech bubble with a plus: "add friend". Drawn here rather than using a brand logo.
const ICON_LINE_ADD = `<svg ${SVG_ATTRS}><path d="M12 4c-4.4 0-8 3-8 6.8 0 2.2 1.2 4.1 3.1 5.4L6.5 20l3.7-2.2c.6.1 1.2.2 1.8.2 4.4 0 8-3 8-6.8S16.4 4 12 4z"/><path d="M12 8.4v4.8M9.6 10.8h4.8"/></svg>`;
const ICON_COPY = `<svg class="card-icon__copy" ${SVG_ATTRS}><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const ICON_CHECK = `<svg class="card-icon__done" ${SVG_ATTRS}><path d="M20 6 9 17l-5-5"/></svg>`;

// Arrow leaving a box: "open the profile". Generic on purpose, not a brand logo.
const ICON_OPEN = `<svg ${SVG_ATTRS}><path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5"/></svg>`;

// Profile links are shared with tracking parameters (?utm_source=...); keep only the profile itself.
const ICON_PIN = `<svg ${SVG_ATTRS}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>`;
export function cleanLinkedinUrl(value) {
  let url;
  try {
    url = new URL(String(value).trim());
  } catch {
    throw new Error(`card linkedin must be a full https URL, got: ${value}`);
  }
  if (url.protocol !== 'https:' || !/(^|\.)linkedin\.com$/.test(url.hostname)) {
    throw new Error(`card linkedin must be an https://...linkedin.com/ URL, got: ${value}`);
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

// Icon-only controls: the name lives in aria-label/title, nothing is printed on the card.
function iconLink({ href, label, icon, variant }) {
  return `<a class="card-icon card-icon--${variant}" href="${escapeHtml(href)}" target="_blank" rel="noopener" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${icon}</a>`;
}

function iconCopyButton({ text, label }) {
  return `<button class="card-icon card-icon--ghost" type="button" data-copy="${escapeHtml(text)}" data-copied="已複製" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${ICON_COPY}${ICON_CHECK}</button>`;
}

// One line of contact info: label, value, and small icon actions on the far right.
// More platforms later means one more contactRow() in renderCard.
// One platform per row: its name on the left, icon buttons at the far right. The ID/URL itself is not
// printed (the copy button still copies it); it lives in the link and the button's data-copy.
function contactRow({ label, actions }) {
  return `
          <li class="card__row">
            <span class="card__row-label">${escapeHtml(label)}</span>
            <span class="card__row-actions">${actions.join('')}</span>
          </li>`;
}

// A deliberately small card: name, title, contact and a QR code that opens the card page.
export function renderCard(attributes) {
  for (const key of ['name', 'role', 'company']) {
    if (!attributes[key]) throw new Error(`card requires ${key} front matter`);
  }

  const place = attributes.location ? String(attributes.location).trim() : '';
  const location = place
    ? `
        <p class="card__location">${ICON_PIN}<span>${escapeHtml(place)}</span></p>`
    : '';

  const lineId = attributes.line_id ? String(attributes.line_id) : '';
  const rows = [];
  if (lineId) {
    rows.push(contactRow({
      label: 'LINE',
      actions: [
        iconLink({ href: lineAddFriendUrl(lineId), label: '加 LINE 好友', icon: ICON_LINE_ADD, variant: 'line' }),
        iconCopyButton({ text: lineId, label: '複製 LINE ID' })
      ]
    }));
  }
  if (attributes.linkedin) {
    const url = cleanLinkedinUrl(attributes.linkedin);
    rows.push(contactRow({
      label: 'LINKEDIN',
      actions: [
        iconLink({ href: url, label: '開啟 LinkedIn 個人檔案', icon: ICON_OPEN, variant: 'linkedin' }),
        iconCopyButton({ text: url, label: '複製 LinkedIn 連結' })
      ]
    }));
  }
  const contact = rows.length ? `
      <div class="card__contact">
        <ul class="card__rows" aria-label="聯絡方式">${rows.join('')}
        </ul>
        <p class="card__sr" role="status" aria-live="polite" data-copy-status></p>
      </div>` : '';

  let qr = '';
  if (attributes.qr !== false) {
    const own = attributes.qr ? safeUrl(attributes.qr) : '';
    const label = `${attributes.name} 的名片 QR Code`;
    const picture = own
      ? `<img src="${escapeHtml(own)}" alt="${escapeHtml(label)}" decoding="async">`
      : qrSvg(createQrMatrix(cardQrTarget(attributes)), { label });
    // The picture itself is the download link: no visible caption.
    qr = `
    <figure class="card__qr">
      <a class="card__qr-link" href="${escapeHtml(own || CARD_QR_PNG)}" download aria-label="下載 QR Code 圖片">${picture}</a>
    </figure>`;
  }

  return `<nav class="card-top" aria-label="名片導覽">
    <a href="/">← ${SITE_TITLE}</a><a href="/about/">關於我 →</a>
  </nav>
  <article class="card${qr ? ' card--qr' : ''}" aria-labelledby="card-name">
    <div class="card__main">
      <span class="card__mark" aria-hidden="true">${escapeHtml(cardInitials(attributes.name))}</span>
      <p class="card__company">${escapeHtml(attributes.company)}</p>
      <div class="card__name">
        <h1 id="card-name">${escapeHtml(attributes.name)}</h1>
        <p class="card__role">${escapeHtml(attributes.role)}</p>${location}
      </div>${contact}
    </div>${qr}
  </article>`;
}

async function writePage(url, html) {
  const target = path.join(OUTPUT, url.replace(/^\//, ''), 'index.html');
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, html);
}

function postMeta(post) {
  const category = post.category
    ? ` · <a href="/categories/${encodeURIComponent(taxonomySlug(post.category))}/">${escapeHtml(post.category)}</a>`
    : '';
  return `<time datetime="${post.date.replace(' ', 'T')}">${post.displayDate}</time>${category}`;
}

function postCard(post) {
  return `<article class="post-card">
    <p class="post-meta">${postMeta(post)}</p>
    <h2><a href="${encodeURI(post.url)}">${escapeHtml(post.title)}</a></h2>
    <div class="excerpt">${renderMarkdown(post.excerpt)}</div>
    <a class="read-more" href="${encodeURI(post.url)}">繼續閱讀</a>
  </article>`;
}

function pagination(page, pages) {
  if (pages < 2) return '';
  const links = [];
  for (let index = 1; index <= pages; index += 1) {
    const href = index === 1 ? '/' : `/page/${index}/`;
    links.push(index === page
      ? `<span aria-current="page">${index}</span>`
      : `<a href="${href}">${index}</a>`);
  }
  return `<nav class="pagination" aria-label="分頁">${links.join('')}</nav>`;
}

function taxonomyList(items, base) {
  return `<div class="taxonomy">${items.map(([name, posts]) =>
    `<a href="/${base}/${encodeURIComponent(taxonomySlug(name))}/">${escapeHtml(name)} <span>${posts.length}</span></a>`
  ).join('')}</div>`;
}

function groupPosts(posts, field) {
  const groups = new Map();
  for (const post of posts) {
    const names = field === 'tags' ? post.tags : post.category ? [post.category] : [];
    for (const name of names) groups.set(name, [...(groups.get(name) ?? []), post]);
  }
  return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right, 'zh-Hant'));
}

async function renderTaxonomy(posts, field, base, title) {
  const groups = groupPosts(posts, field);
  const slugs = new Map();
  for (const [name] of groups) {
    const slug = taxonomySlug(name);
    if (slugs.has(slug)) throw new Error(`taxonomy path collision: ${slugs.get(slug)} and ${name}`);
    slugs.set(slug, name);
  }
  await writePage(`/${base}/`, renderLayout({
    title,
    canonical: `/${base}/`,
    content: `<header class="page-heading"><p>${groups.length} 個主題</p><h1>${title}</h1></header>${taxonomyList(groups, base)}`
  }));

  for (const [name, entries] of groups) {
    const url = `/${base}/${taxonomySlug(name)}/`;
    const list = entries.map(postCard).join('');
    await writePage(url, renderLayout({
      title: name,
      canonical: encodeURI(url),
      content: `<header class="page-heading"><p>${title}</p><h1>${escapeHtml(name)}</h1></header>${list}`
    }));
  }
}

export async function copyStaticAssets(source = SOURCE, output = OUTPUT) {
  await mkdir(output, { recursive: true });
  for (const name of ['images', 'uploads', 'diagrams']) {
    try {
      await cp(path.join(source, name), path.join(output, name), { recursive: true });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  await cp(path.join(source, 'CNAME'), path.join(output, 'CNAME'));
}

async function build() {
  await rm(OUTPUT, { recursive: true, force: true });
  const filenames = (await readdir(path.join(SOURCE, '_posts'))).filter(name => name.endsWith('.md'));
  const posts = await Promise.all(filenames.map(async filename =>
    createPost(filename, await readFile(path.join(SOURCE, '_posts', filename), 'utf8'))
  ));
  posts.sort((left, right) => right.date.localeCompare(left.date));

  for (const post of posts) {
    const tags = post.tags.map(tag =>
      `<a href="/tags/${encodeURIComponent(taxonomySlug(tag))}/">${escapeHtml(tag)}</a>`
    ).join('');
    const content = `<article class="post">
      <header><p class="post-meta">${postMeta(post)}</p><h1>${escapeHtml(post.title)}</h1></header>
      <div class="post-body">${renderMarkdown(post.body)}</div>
      ${tags ? `<footer class="post-tags">${tags}</footer>` : ''}
    </article>`;
    await writePage(post.url, renderLayout({
      title: post.title,
      canonical: encodeURI(post.url),
      description: summarizeMarkdown(post.excerpt),
      content
    }));
  }

  const pages = Math.ceil(posts.length / POSTS_PER_PAGE);
  for (let page = 1; page <= pages; page += 1) {
    const start = (page - 1) * POSTS_PER_PAGE;
    const url = page === 1 ? '/' : `/page/${page}/`;
    const search = page === 1 ? renderHomeSearch() : '';
    const content = `${search}${posts.slice(start, start + POSTS_PER_PAGE).map(postCard).join('')}${pagination(page, pages)}`;
    await writePage(url, renderLayout({ title: page === 1 ? SITE_TITLE : `第 ${page} 頁`, canonical: url, content }));
  }

  const archives = posts.map(post =>
    `<li><time>${post.displayDate}</time><a href="${encodeURI(post.url)}">${escapeHtml(post.title)}</a></li>`
  ).join('');
  await writePage('/archives/', renderLayout({
    title: '歸檔', canonical: '/archives/',
    content: `<header class="page-heading"><p>${posts.length} 篇文章</p><h1>歸檔</h1></header><ol class="archive">${archives}</ol>`
  }));
  await renderTaxonomy(posts, 'tags', 'tags', '標籤');
  await renderTaxonomy(posts, 'category', 'categories', '分類');
  await writePage('/search/', renderLayout({
    title: '搜尋',
    canonical: '/search/',
    content: `<section class="search-page">
      <header class="page-heading"><p>搜尋 ${posts.length} 篇文章</p><h1>搜尋</h1></header>
      <div class="search-field">
        <label for="search-input">關鍵字</label>
        <input id="search-input" type="search" inputmode="search" autocomplete="off" placeholder="輸入標題、分類、標籤或內容" autofocus>
      </div>
      <p id="search-status" role="status" aria-live="polite">輸入關鍵字開始搜尋</p>
      <ol id="search-results" class="search-results"></ol>
    </section>`
  }));

  for (const [folder, url] of [['about', '/about/'], ['Privacy-Policy', '/Privacy-Policy/']]) {
    const page = parseDocument(await readFile(path.join(SOURCE, folder, 'index.md'), 'utf8'));
    await writePage(url, renderLayout({
      title: page.attributes.title,
      canonical: url,
      content: `<article class="post"><header><h1>${escapeHtml(page.attributes.title)}</h1></header><div class="post-body">${renderMarkdown(page.body)}</div></article>`
    }));
  }

  const card = parseDocument(await readFile(path.join(SOURCE, 'card', 'index.md'), 'utf8'));
  const cardDesc = cardDescription(card.attributes);
  const qr = card.attributes.qr;
  if (qr && qr.startsWith('/')) {
    // Fail the build rather than publish a card with a broken QR image.
    await access(path.join(SOURCE, qr)).catch(() => {
      throw new Error(`card qr image not found: source${qr} (put the file in source/uploads/ or clear \`qr\` in source/card/index.md)`);
    });
  }
  await writePage('/card/', renderLayout({
    title: card.attributes.title ?? `${card.attributes.name} 名片`,
    canonical: '/card/',
    description: cardDesc,
    head: renderCardHead(card.attributes, cardDesc),
    bare: true,
    content: renderCard(card.attributes)
  }));
  if (cardUsesGeneratedQr(card.attributes)) {
    await writeFile(path.join(OUTPUT, 'card', 'qr.png'), renderCardQrPng(card.attributes));
  }

  await copyStaticAssets();
  await mkdir(path.join(OUTPUT, 'assets'), { recursive: true });
  const styles = await less.render(await readFile(path.join(ROOT, 'assets', 'main.less'), 'utf8'), { compress: true });
  await writeFile(path.join(OUTPUT, 'assets', 'main.css'), styles.css);
  await cp(path.join(ROOT, 'assets', 'main.js'), path.join(OUTPUT, 'assets', 'main.js'));
  await writeFile(path.join(OUTPUT, 'search.json'), JSON.stringify(createSearchIndex(posts)));

  const sitemap = posts.map(post => `${SITE_URL}${encodeURI(post.url)}`)
    .concat(['/','/archives/','/tags/','/categories/','/search/','/about/','/card/'].map(url => `${SITE_URL}${url}`));
  await writeFile(path.join(OUTPUT, 'sitemap.txt'), `${sitemap.join('\n')}\n`);
  console.log(`Built ${posts.length} posts into public/`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await build();
