import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  cardDescription,
  cleanLinkedinUrl,
  cardInitials,
  cardQrTarget,
  cardUsesGeneratedQr,
  copyStaticAssets,
  createSearchIndex,
  createPost,
  lineAddFriendUrl,
  renderCard,
  renderLayout,
  renderHomeSearch,
  renderCardHead,
  renderMarkdown,
  summarizeMarkdown,
  taxonomySlug
} from '../scripts/site.mjs';

const cardAttributes = {
  name: 'NiJia Lin',
  role: 'Senior Engineer',
  company: 'LINE TAIWAN LIMITED',
  location: 'Taipei',
  line_id: 'linsanity56'
};

test('createPost parses front matter and preserves the published filename route', () => {
  const post = createPost('Python-operator.md', `---
title: Python - operator
tags:
  - Python
  - operator
categories: Python
abbrlink: 1458295714
date: 2020-01-07 23:12:22
---

Body
<!-- more -->
More`);

  assert.equal(post.title, 'Python - operator');
  assert.deepEqual(post.tags, ['Python', 'operator']);
  assert.equal(post.category, 'Python');
  assert.equal(post.url, '/2020/01/07/Python-operator/');
  assert.equal(post.excerpt.trim(), 'Body');
});

test('renderMarkdown keeps image URLs and adds native lazy loading', () => {
  const html = renderMarkdown([
    '![](/images/example.png)',
    '![](../uploads/avatar.jpg)',
    '![](https://i.imgur.com/example.png)'
  ].join('\n\n'));

  assert.match(html, /src="\/images\/example\.png"/);
  assert.match(html, /src="\.\.\/uploads\/avatar\.jpg"/);
  assert.match(html, /src="https:\/\/i\.imgur\.com\/example\.png"/);
  assert.equal((html.match(/loading="lazy"/g) ?? []).length, 3);
});

test('renderMarkdown creates stable anchors for existing section links', () => {
  const html = renderMarkdown('# 關於 Gemini API Price');

  assert.match(html, /<h1 id="關於-gemini-api-price">/);
});

test('taxonomySlug creates safe paths', () => {
  assert.equal(taxonomySlug('Pub/Sub'), 'Pub-Sub');
  assert.equal(taxonomySlug('JavaScript\\TypeScript'), 'JavaScript-TypeScript');
  assert.throws(() => taxonomySlug('..'), /invalid taxonomy/);
});

test('createSearchIndex produces compact searchable plain text', () => {
  const post = createPost('search-post.md', `---
title: LINE Bot 搜尋
tags: [LINE, JavaScript]
categories: 技術
date: 2026-08-26 10:00:00
---

# 前言

使用 **原生 JavaScript** 建立搜尋。`);

  assert.deepEqual(createSearchIndex([post]), [{
    title: 'LINE Bot 搜尋',
    url: '/2026/08/26/search-post/',
    date: '2026-08-26',
    category: '技術',
    tags: ['LINE', 'JavaScript'],
    text: '前言 使用 原生 JavaScript 建立搜尋。'
  }]);
});

test('renderHomeSearch submits queries to the search page', () => {
  const html = renderHomeSearch();

  assert.match(html, /action="\/search\/"/);
  assert.match(html, /name="q"/);
  assert.match(html, /role="search"/);
});

test('renderLayout includes Google Analytics on every page', () => {
  const html = renderLayout({ title: '文章', content: '<p>內容</p>' });

  assert.match(html, /G-FYYPR3Z2K3/);
  assert.match(html, /googletagmanager\.com\/gtag\/js/);
});

test('summarizeMarkdown returns a compact plain-text description', () => {
  const description = summarizeMarkdown(`
![](/images/example.png)

# 前言

使用 **JavaScript** 建立[網站](https://example.com)。
`);

  assert.equal(description, '前言 使用 JavaScript 建立網站。');
});

test('copyStaticAssets preserves nested image and upload paths', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'nijia-site-'));
  const source = path.join(root, 'source');
  const output = path.join(root, 'public');

  await writeFile(path.join(root, 'placeholder'), '');
  await import('node:fs/promises').then(({ mkdir }) =>
    Promise.all([
      mkdir(path.join(source, 'images', 'nested'), { recursive: true }),
      mkdir(path.join(source, 'uploads'), { recursive: true })
    ])
  );
  await writeFile(path.join(source, 'images', 'nested', 'photo.jpg'), 'image');
  await writeFile(path.join(source, 'uploads', 'avatar.jpg'), 'avatar');
  await writeFile(path.join(source, 'CNAME'), 'nijialin.com\n');

  await copyStaticAssets(source, output);

  assert.equal(await readFile(path.join(output, 'images', 'nested', 'photo.jpg'), 'utf8'), 'image');
  assert.equal(await readFile(path.join(output, 'uploads', 'avatar.jpg'), 'utf8'), 'avatar');
  assert.equal(await readFile(path.join(output, 'CNAME'), 'utf8'), 'nijialin.com\n');
});

test('renderCard is just name, title, contact and a QR code', () => {
  const html = renderCard(cardAttributes);

  assert.match(html, /<h1 id="card-name">NiJia Lin<\/h1>/);
  assert.match(html, /Senior Engineer/);
  assert.match(html, /LINE TAIWAN LIMITED/);
  assert.match(html, /<p class="card__location"><svg[^>]*>[\s\S]*?<\/svg><span>Taipei<\/span><\/p>/);
  assert.doesNotMatch(html, /card__row-value|<code/, 'IDs are not printed, only buttons');
  assert.doesNotMatch(html.replace(/<(a|button)\b[^>]*>/g, ''), /linsanity56/, 'the LINE ID is only in links and copy buttons');
  assert.doesNotMatch(html, /<img|自我介紹/);
});

test('renderCard shows an optional location with a small pin under the title', () => {
  const html = renderCard(cardAttributes);

  assert.ok(html.indexOf('card__role') < html.indexOf('card__location'), 'location follows the title');
  assert.ok(html.indexOf('card__location') < html.indexOf('card__contact'), 'and comes before the contact rows');
  assert.match(html, /<p class="card__location"><svg[^>]*aria-hidden="true"/);
  assert.doesNotMatch(renderCard({ ...cardAttributes, location: undefined }), /card__location/);
  assert.doesNotMatch(renderCard({ ...cardAttributes, location: '   ' }), /card__location/);
  assert.match(renderCard({ ...cardAttributes, location: '<b>Taipei</b> & Co' }), /<span>&lt;b&gt;Taipei&lt;\/b&gt; &amp; Co<\/span>/);
});

test('cardInitials makes up to two initials', () => {
  assert.equal(cardInitials('NiJia Lin'), 'NL');
  assert.equal(cardInitials('  nijia  '), 'N');
  assert.equal(cardInitials('Ada Byron Lovelace'), 'AB');
  assert.equal(cardInitials('林 佳宇'), '林佳');
  assert.equal(cardInitials('   '), '');
});

test('renderCard lays out a paper face, a decorative monogram and the QR side panel', () => {
  const html = renderCard(cardAttributes);

  assert.match(html, /<div class="card__main">/);
  assert.match(html, /<span class="card__mark" aria-hidden="true">NL<\/span>/);
  assert.match(html, /<figure class="card__qr">/);
  assert.ok(html.indexOf('card__main') < html.indexOf('card__qr'), 'face comes before the QR panel');
  assert.doesNotMatch(renderCard({ ...cardAttributes, qr: false }), /card__qr/);
  assert.match(renderCard({ ...cardAttributes, qr: false }), /card__mark/);
});

test('renderCard puts small icon actions at the end of the LINE row', () => {
  const html = renderCard(cardAttributes);
  const row = html.match(/<li class="card__row">([\s\S]*?)<\/li>/)[1];

  assert.match(html, /<ul class="card__rows" aria-label="聯絡方式">/);
  assert.match(row, /<span class="card__row-label">LINE<\/span>/);
  assert.ok(row.indexOf('card__row-label') < row.indexOf('card__row-actions'), 'icons come after the label, at the far right');
  assert.doesNotMatch(row, /card__row-value/);

  const actions = row.match(/<span class="card__row-actions">([\s\S]*)<\/span>/)[1];
  assert.match(actions, /<a class="card-icon card-icon--line"[^>]*aria-label="加 LINE 好友"/);
  assert.match(actions, /<button class="card-icon card-icon--ghost"[^>]*aria-label="複製 LINE ID"/);
  assert.equal(actions.replace(/<[^>]*>/g, '').trim(), '', 'icon buttons print no text');
  assert.equal((actions.match(/<svg/g) ?? []).length, 3, 'line icon, copy icon and copied check mark');
  assert.match(html, /role="status" aria-live="polite" data-copy-status/);
});

test('renderCard links LINE contact and offers a copy button', () => {
  const html = renderCard(cardAttributes);

  assert.equal(lineAddFriendUrl('linsanity56'), 'https://line.me/ti/p/~linsanity56');
  assert.match(html, /href="https:\/\/line\.me\/ti\/p\/~linsanity56"/);
  assert.match(html, /data-copy="linsanity56"/);
  assert.doesNotMatch(renderCard({ ...cardAttributes, line_id: undefined }), /line\.me|data-copy/);
});

const linkedinShare = 'https://www.linkedin.com/in/jia-yu-lin-8991a9135?utm_source=share_via&utm_content=profile&utm_medium=member_ios';

test('cleanLinkedinUrl drops tracking parameters and refuses anything but linkedin.com over https', () => {
  assert.equal(cleanLinkedinUrl(linkedinShare), 'https://www.linkedin.com/in/jia-yu-lin-8991a9135');
  assert.equal(cleanLinkedinUrl(' https://linkedin.com/in/ada/ '), 'https://linkedin.com/in/ada');
  for (const bad of ['http://www.linkedin.com/in/x', 'https://evil.example/in/x', 'https://notlinkedin.com/in/x', 'not a url', '']) {
    assert.throws(() => cleanLinkedinUrl(bad), /linkedin/, bad);
  }
});

test('renderCard adds a LinkedIn row below LINE with icon-only open and copy actions', () => {
  const html = renderCard({ ...cardAttributes, linkedin: linkedinShare });
  const rows = [...html.matchAll(/<li class="card__row">([\s\S]*?)<\/li>/g)].map((m) => m[1]);

  assert.equal(rows.length, 2);
  assert.match(rows[0], /linsanity56/);
  assert.match(rows[1], /card__row-label">LINKEDIN</);
  assert.doesNotMatch(rows[1], /card__row-value|<code/, 'the slug is not printed');
  assert.doesNotMatch(rows[1].replace(/<(a|button)\b[^>]*>/g, ''), /jia-yu-lin/);
  assert.match(rows[1], /<a class="card-icon card-icon--linkedin" href="https:\/\/www\.linkedin\.com\/in\/jia-yu-lin-8991a9135"[^>]*rel="noopener[^"]*"[^>]*aria-label="開啟 LinkedIn 個人檔案"/);
  assert.match(rows[1], /data-copy="https:\/\/www\.linkedin\.com\/in\/jia-yu-lin-8991a9135"[^>]*aria-label="複製 LinkedIn 連結"|aria-label="複製 LinkedIn 連結"[^>]*data-copy="https:\/\/www\.linkedin\.com\/in\/jia-yu-lin-8991a9135"/);
  assert.doesNotMatch(html, /utm_/, 'tracking parameters never reach the page');
  assert.equal(rows[1].match(/<span class="card__row-actions">([\s\S]*)<\/span>/)[1].replace(/<[^>]*>/g, '').trim(), '', 'icon buttons print no text');
  assert.doesNotMatch(html, /instagram/i);
});

test('renderCard has no LinkedIn row unless `linkedin` is set, and refuses a bad one', () => {
  assert.doesNotMatch(renderCard(cardAttributes), /linkedin/i);
  assert.equal((renderCard(cardAttributes).match(/<li class="card__row">/g) ?? []).length, 1);
  assert.throws(() => renderCard({ ...cardAttributes, linkedin: 'https://evil.example/in/x' }), /linkedin/);
});

test('renderCard generates an inline QR code with a PNG download by default', () => {
  const html = renderCard(cardAttributes);

  assert.match(html, /class="card card--qr"/);
  assert.match(html, /<svg [^>]*role="img" aria-label="NiJia Lin 的名片 QR Code"/);
  assert.match(html, /<path d="M/);
  assert.match(html, /<a class="card__qr-link" href="\/card\/qr\.png" download aria-label="下載 QR Code 圖片"><svg/);
  assert.doesNotMatch(html, /<figcaption|下載圖片|掃描 QR Code/, 'the QR carries no visible caption');
  assert.equal(cardUsesGeneratedQr(cardAttributes), true);
});

test('renderCard uses the owner\'s own QR image when `qr` is a path', () => {
  const html = renderCard({ ...cardAttributes, qr: '/uploads/qr.png' });

  assert.match(html, /<img src="\/uploads\/qr\.png" alt="NiJia Lin 的名片 QR Code"/);
  assert.match(html, /href="\/uploads\/qr\.png" download/);
  assert.doesNotMatch(html, /<a class="card__qr-link"[^>]*><svg/, 'no generated QR when an own image is used');
  assert.equal(cardUsesGeneratedQr({ ...cardAttributes, qr: '/uploads/qr.png' }), false);
});

test('renderCard hides the QR code when `qr` is false', () => {
  const html = renderCard({ ...cardAttributes, qr: false });

  assert.doesNotMatch(html, /card__qr|card--qr/);
  assert.equal(cardUsesGeneratedQr({ ...cardAttributes, qr: false }), false);
});

test('cardQrTarget defaults to the card page and accepts an http(s) override', () => {
  assert.equal(cardQrTarget(cardAttributes), 'https://nijialin.com/card/');
  assert.equal(cardQrTarget({ qr_url: 'https://line.me/ti/p/~linsanity56' }), 'https://line.me/ti/p/~linsanity56');
  assert.equal(cardQrTarget({ qr_url: 'javascript:alert(1)' }), 'https://nijialin.com/card/');
});

test('renderCard escapes content and refuses unsafe image schemes', () => {
  const html = renderCard({ ...cardAttributes, name: '<b>Nijia</b> & co', qr: 'javascript:alert(1)' });

  assert.match(html, /&lt;b&gt;Nijia&lt;\/b&gt; &amp; co/);
  assert.doesNotMatch(html, /javascript:/);
});

test('renderCard requires name, role and company', () => {
  assert.throws(() => renderCard({ ...cardAttributes, company: '' }), /company/);
});

test('card description and head tags carry role, company and LINE ID without an image', () => {
  const description = cardDescription(cardAttributes);
  const head = renderCardHead(cardAttributes, description);

  assert.equal(description, 'Senior Engineer @ LINE TAIWAN LIMITED。LINE ID：linsanity56');
  assert.match(head, /og:title" content="NiJia Lin｜Senior Engineer @ LINE TAIWAN LIMITED"/);
  assert.match(head, /og:url" content="https:\/\/nijialin\.com\/card\/"/);
  assert.doesNotMatch(head, /og:image/);
});

test('renderLayout bare mode drops blog chrome but keeps analytics and extra head tags', () => {
  const bare = renderLayout({ title: '名片', content: '<p>x</p>', bare: true, head: '<meta property="og:type" content="profile">' });
  const full = renderLayout({ title: '名片', content: '<p>x</p>' });

  assert.doesNotMatch(bare, /site-header|<footer>/);
  assert.match(bare, /<body class="bare">/);
  assert.match(bare, /og:type/);
  assert.match(bare, /G-FYYPR3Z2K3/);
  assert.match(full, /site-header/);
  assert.match(full, /href="\/card\/">名片/);
});
