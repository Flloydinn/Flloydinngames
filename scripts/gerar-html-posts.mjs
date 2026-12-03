#!/usr/bin/env node
/* Gera uma página HTML estática por post em p/<slug>/index.html (URL: https://flloydinn.netlify.app/p/<slug>/).
 * Serve para crawlers que não executam JavaScript (WhatsApp, X, Discord, Telegram...): eles leem as meta tags
 * de Open Graph/Twitter e o JSON-LD (BlogPosting + FAQPage) já no HTML. Quem abre no navegador é levado
 * para a experiência completa (post.html?slug=...).
 *
 *   node scripts/gerar-html-posts.mjs            # cria/atualiza as páginas de todos os posts de posts/index.json
 *   node scripts/gerar-html-posts.mjs --check    # só confere (sai com 1 se alguma estiver faltando ou desatualizada)
 *
 * Decisões: o caminho p/<slug>/ não conflita com blog.html nem com posts/ (que tem X-Robots-Tag: noindex).
 * <link rel="canonical"> aponta para post.html?slug=... (a página indexável do site, como no sitemap/GEO); og:url é a
 * própria página estática, porque é ela que as redes compartilham e releem. Sem dependências. */
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://flloydinn.netlify.app';
export const HTML_DIR = 'p';
export const DEFAULT_OG = `${SITE}/assets/og-flloydinn.jpg`;
export const caminhoHtml = slug => `${HTML_DIR}/${slug}/index.html`;
export const urlHtml = slug => `${SITE}/${HTML_DIR}/${slug}/`;
const exists = p => access(path.join(ROOT, p)).then(() => true, () => false);

export const esc = s => String(s == null ? '' : s)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dataLonga = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso)); return m ? `${+m[3]} de ${MESES[+m[2] - 1]} de ${m[1]}` : ''; };

// ---------- Markdown (o subconjunto que o blog usa) -> HTML seguro ----------
function inline(raw) {
  let t = esc(raw);                                                   // escapa tudo primeiro; só as marcas abaixo viram tags
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  t = t.replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+|\/?post\.html\?slug=[a-z0-9-]+)\)/g, (_, txt, url) =>
    /^https:/.test(url) ? `<a href="${url}" rel="noopener" target="_blank">${txt}</a>` : `<a href="/${url.replace(/^\//, '')}">${txt}</a>`);
  return t;
}

export function mdParaHtml(md) {
  const out = []; let par = [], lista = null, citacao = [], primeiroH1 = true;
  const fechaPar = () => { if (par.length) { out.push(`<p>${inline(par.join(' '))}</p>`); par = []; } };
  const fechaLista = () => { if (lista) { out.push(`<ul>${lista.map(i => `<li>${inline(i)}</li>`).join('')}</ul>`); lista = null; } };
  const fechaCit = () => { if (citacao.length) { out.push(`<blockquote><p>${inline(citacao.join(' '))}</p></blockquote>`); citacao = []; } };
  for (const linha of String(md).replace(/\r/g, '').split('\n')) {
    let m;
    if (!linha.trim()) { fechaPar(); fechaLista(); fechaCit(); continue; }
    if ((m = /^(#{1,3})\s+(.*)$/.exec(linha))) {
      fechaPar(); fechaLista(); fechaCit();
      if (m[1].length === 1) { if (primeiroH1) { primeiroH1 = false; continue; } out.push(`<h2>${inline(m[2])}</h2>`); }   // o h1 da página é o título do post
      else out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
      continue;
    }
    if ((m = /^\s*[-*]\s+(.*)$/.exec(linha))) { fechaPar(); fechaCit(); (lista = lista || []).push(m[1]); continue; }
    if ((m = /^>\s?(.*)$/.exec(linha))) { fechaPar(); fechaLista(); citacao.push(m[1]); continue; }
    fechaLista(); fechaCit(); par.push(linha.trim());
  }
  fechaPar(); fechaLista(); fechaCit();
  return out.join('\n');
}

// ---------- JSON-LD ----------
const imagemAbsoluta = c => /^assets\/[\w\/.-]+\.(jpe?g|png|webp)$/i.test(String(c || '')) ? `${SITE}/${c}` : DEFAULT_OG;
export const urlCanonica = slug => `${SITE}/post.html?slug=${encodeURIComponent(slug)}`;

export function ldBlogPosting(post, cover = imagemAbsoluta(post.cover)) {
  const url = urlCanonica(post.slug);
  const o = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', '@id': url + '#article', mainEntityOfPage: url, url,
    headline: String(post.title).slice(0, 110), description: post.excerpt || undefined, image: [cover],
    datePublished: /^\d{4}-\d{2}-\d{2}/.test(post.dateISO || '') ? post.dateISO : undefined, inLanguage: 'pt-BR',
    author: { '@type': 'Person', name: post.author || 'Flloydinn' },
    publisher: { '@type': 'Organization', '@id': `${SITE}/#org`, name: 'Flloydinn', logo: { '@type': 'ImageObject', url: `${SITE}/assets/apple-touch-icon.png` } },
    isPartOf: { '@type': 'Blog', '@id': `${SITE}/blog.html#blog`, name: 'Blog Flloydinn' },
    keywords: Array.isArray(post.tags) && post.tags.length ? post.tags.join(', ') : undefined,
    articleSection: post.category || undefined,
    about: post.game ? { '@type': 'VideoGame', name: post.game } : undefined
  };
  return o;
}
/** FAQPage a partir de post.faq = [{ q, a }]; null se não houver perguntas */
export function ldFaq(post) {
  const f = (post.faq || []).filter(x => x && x.q && x.a);
  if (!f.length) return null;
  return { '@context': 'https://schema.org', '@type': 'FAQPage', '@id': urlCanonica(post.slug) + '#faq',
    mainEntity: f.map(x => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) };
}
/** <script type="application/ld+json"> com escape seguro ("<" vira \u003c, então nada fecha a tag antes da hora) */
export const ldScript = (obj, id) => `<script type="application/ld+json"${id ? ` id="${id}"` : ''}>${JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}</script>`;

// ---------- a página ----------
export function htmlDoPost(post, md) {
  const canonical = urlCanonica(post.slug), estatica = urlHtml(post.slug);
  const cover = imagemAbsoluta(post.cover);
  const dims = cover === DEFAULT_OG || /\/assets\/blog\/[\w-]+\.png$/.test(cover);
  const titulo = `${post.title} — Blog Flloydinn`;
  const desc = String(post.excerpt || '').slice(0, 300);
  const alt = `Capa: ${post.title}`;
  const faq = ldFaq(post);
  return `<!doctype html>
<html lang="pt-br">
<head>
  <meta charset="utf-8">
  <title>${esc(titulo)}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${esc(desc)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:site_name" content="Flloydinn">
  <meta property="og:locale" content="pt_BR">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${esc(titulo)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:url" content="${esc(estatica)}">
  <meta property="og:image" content="${esc(cover)}">
${dims ? '  <meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">\n' : ''}  <meta property="og:image:alt" content="${esc(alt)}">
  <meta property="article:published_time" content="${esc(post.dateISO)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(titulo)}">
  <meta name="twitter:description" content="${esc(desc)}">
  <meta name="twitter:image" content="${esc(cover)}">
  <meta name="twitter:image:alt" content="${esc(alt)}">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
  ${ldScript(ldBlogPosting(post, cover), 'ld-post')}
${faq ? '  ' + ldScript(faq, 'ld-faq') + '\n' : ''}  <style>
    body{margin:0;background:#0b0b0c;color:#f2f2f2;font:17px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
    main{max-width:720px;margin:0 auto;padding:1.5rem 1rem 3rem}
    a{color:#ff5a5a}
    h1{font-size:2rem;line-height:1.2;margin:.4rem 0}
    h2{margin-top:2rem;border-left:4px solid #8f0000;padding-left:.6rem}
    img.capa{width:100%;height:auto;border-radius:.6rem;border:1px solid #222}
    .meta{color:#aaa;font-size:.9rem}
    .ler{display:inline-block;margin:1rem 0;padding:.6rem 1rem;background:#8f0000;color:#fff;border-radius:.4rem;text-decoration:none;font-weight:700}
    blockquote{margin:1rem 0;padding:.2rem 1rem;border-left:3px solid #444;color:#ccc}
  </style>
  <script>location.replace(${JSON.stringify('/post.html?slug=' + post.slug).replace(/</g, '\\u003c')})</script>
</head>
<body>
  <main>
    <p class="meta"><a href="${SITE}/blog.html">Blog Flloydinn</a> · ${esc(post.category)} · ${esc(dataLonga(post.dateISO))} · ${esc(post.readMin)} min de leitura</p>
    <h1>${esc(post.title)}</h1>
    <p class="meta">${esc(post.excerpt)}</p>
    <img class="capa" src="${esc(cover)}" alt="${esc(alt)}" width="1200" height="630">
    <p><a class="ler" href="${esc(canonical)}">Ler no site Flloydinn</a></p>
${mdParaHtml(md)}
    <p><a class="ler" href="${esc(canonical)}">Abrir a versão completa no site</a></p>
  </main>
</body>
</html>
`;
}

/** Gera (write:true) ou só confere (write:false) as páginas de todos os posts. Devolve a lista de caminhos criados/atualizados (ou desatualizados). */
export async function gerarHtmlPosts({ write = true, slugs = null } = {}) {
  const idx = JSON.parse((await readFile(path.join(ROOT, 'posts/index.json'), 'utf8')).replace(/^﻿/, ''));
  const mudou = [];
  for (const p of idx.posts) {
    if (slugs && !slugs.includes(p.slug)) continue;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(p.slug)) || !/^[\w-]+\.md$/.test(String(p.file))) continue;   // a validação de dados já reclama desses casos
    if (!(await exists('posts/' + p.file))) continue;
    const html = htmlDoPost(p, await readFile(path.join(ROOT, 'posts', p.file), 'utf8'));
    const rel = caminhoHtml(p.slug);
    const atual = (await exists(rel)) ? await readFile(path.join(ROOT, rel), 'utf8') : null;
    if (atual === html) continue;
    mudou.push(rel);
    if (write) { await mkdir(path.dirname(path.join(ROOT, rel)), { recursive: true }); await writeFile(path.join(ROOT, rel), html, 'utf8'); }
  }
  return mudou;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  gerarHtmlPosts({ write: !check }).then(l => {
    if (check) { l.length ? (console.error('✗ páginas estáticas ausentes ou desatualizadas:\n  - ' + l.join('\n  - ') + '\nrode: node scripts/gerar-html-posts.mjs'), process.exit(1)) : console.log('✓ páginas estáticas em dia'); }
    else console.log(l.length ? '✓ geradas/atualizadas:\n  - ' + l.join('\n  - ') : '✓ nada a atualizar (páginas já em dia)');
  }).catch(e => { console.error('✗', e.message); process.exit(1); });
}
