/* Links internos automáticos do blog: escolhe posts anteriores relacionados e confere os links que a IA escreveu.
 * Sem dependências. Usado por scripts/gerar-post-semanal.mjs. */

export const urlPost = slug => `/post.html?slug=${slug}`;                       // URL relativa de um post
const URL_INTERNA = /^\/post\.html\?slug=([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const STOP = new Set('para como mais pelo pela pelos pelas sobre entre ainda depois antes quando onde esse essa isso este esta isto seus suas dele dela eles elas muito também já são foi ser está vai vem tem têm com sem por uma uns umas dos das nos nas that this with from have will your about their there what when into over after'.split(' '));
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const tokens = s => new Set(norm(s).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)));
const inter = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };

/** Escolhe até `max` posts anteriores relacionados ao assunto do novo artigo.
 *  tema: { titulo, texto (títulos+resumos das notícias), categoria }. Pontuação: tags e "game" do post (peso 3),
 *  palavras do título/resumo do post (peso 1), mesma categoria (0,5). Só entram posts com pontuação > 0. */
export function sugerirLinks(tema, posts, max = 5) {
  const alvo = tokens(`${tema.titulo} ${tema.texto || ''}`);
  const pontuados = (posts || []).map(p => {
    const tagsTk = new Set((p.tags || []).flatMap(t => [...tokens(t)]));
    const gameTk = tokens(p.game || '');
    const txtTk = tokens(`${p.title} ${p.excerpt || ''}`);
    const score = 3 * inter(tagsTk, alvo) + 3 * inter(gameTk, alvo) + inter(txtTk, alvo) + (p.category && p.category === tema.categoria ? 0.5 : 0);
    return { p, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score || String(b.p.dateISO).localeCompare(String(a.p.dateISO)));
  return pontuados.slice(0, max).map(({ p }) => ({ titulo: p.title, slug: p.slug, url: urlPost(p.slug), resumo: String(p.excerpt || '').slice(0, 200), tags: (p.tags || []).slice(0, 5) }));
}

/** Links Markdown do corpo: [âncora](url) */
export function linksDoCorpo(body) {
  return [...String(body || '').matchAll(/\[([^\]\n]*)\]\(([^)\n]*)\)/g)].map(m => ({ ancora: m[1], url: m[2] }));
}

/** Confere os links do corpo: no máximo 2, só internos (/post.html?slug=...) e só para slugs que existem em posts/index.json. */
export function checarLinksInternos(body, slugsExistentes) {
  const erros = [];
  const links = linksDoCorpo(body);
  if (links.length > 2) erros.push(`corpo com ${links.length} links internos (máximo 2)`);
  for (const { ancora, url } of links) {
    const m = URL_INTERNA.exec(url);
    if (!m) { erros.push(`link fora do padrão interno: ${url.slice(0, 60)}`); continue; }
    if (!slugsExistentes.has(m[1])) erros.push(`link interno para slug inexistente: ${m[1]}`);
    if (!ancora.trim() || ancora.length > 60) erros.push('âncora de link interno vazia ou longa demais');
  }
  // "](" sem ser um link bem formado também é rejeitado
  const aberturas = (String(body).match(/\]\(/g) || []).length;
  if (aberturas !== links.length) erros.push('link Markdown malformado');
  return erros;
}

/** Texto do corpo sem as URLs dos links (para contar palavras e conferir números sem contar o slug) */
export const semUrlsDeLinks = body => String(body || '').replace(/\]\([^)\n]*\)/g, ']');
