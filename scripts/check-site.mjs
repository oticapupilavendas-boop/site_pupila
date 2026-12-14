import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const assert = (condition, message) => { if (!condition) failures.push(message); };
const attributes = tag => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
const context = { window: {} };
vm.createContext(context);
for (const file of ['assets/catalog-products.js', 'assets/meta-catalog-data.js', 'assets/pages.js', 'assets/lens-pages.js', 'assets/routes.js']) vm.runInContext(read(file), context, { filename: file, timeout: 1000 });
new vm.Script(read('assets/app.js'));
const pages = context.window.PUPILA_PAGES;
const products = context.window.PUPILA_DATA.products;
const metaCatalog = context.window.PUPILA_META_CATALOG;
const config = JSON.parse(read('site-config.json'));
const siteBasePath = config.siteUrl ? new URL(config.siteUrl).pathname.replace(/\/$/, '') : '';
assert(Object.keys(pages).length === 40 + metaCatalog.filter(model => !/wayfarer/i.test(model.name)).length, 'quantidade inesperada de páginas');
const adultProducts = products.filter(product => !product.categories.includes('oculos-infantis'));
assert(adultProducts.length === 18 && new Set(adultProducts.map(product => product.brand)).size === adultProducts.length, 'o catálogo adulto deve ter uma armação por marca');
assert(['marcas/index.html', 'marcas/modelo/index.html'].every(route => !fs.existsSync(path.join(root, route)) && !Object.hasOwn(context.window.PUPILA_ROUTES, route)), 'página de marcas ainda presente');
const productRoutes = new Set([
  'oculos-de-grau/index.html', 'oculos-de-sol/index.html', 'relogios/index.html',
  ...Object.keys(pages).filter(route => route.startsWith('lentes/')),
  ...products.map(product => `${product.route}/index.html`),
  ...Object.keys(pages).filter(route => route.startsWith('oculos-meta/') && route !== 'oculos-meta/index.html')
]);
assert(context.window.PUPILA_META_VIEWS.length === 6, 'a galeria deve oferecer seis ângulos');
assert(metaCatalog.length === 9 && new Set(metaCatalog.map(model => model.slug)).size === metaCatalog.length, 'o catálogo Meta deve apresentar nove modelos únicos');
const metaListing = read('oculos-meta/index.html');
assert((metaListing.match(/class="catalog-card meta-catalog-card"/g) || []).length === metaCatalog.length, 'catálogo Meta deve ter um cartão por modelo');
assert(!/generation|geração/i.test(metaListing), 'o catálogo Meta não deve exibir gerações');
for (const model of metaCatalog) {
  const route = /wayfarer/i.test(model.name) ? 'ray-ban-meta/index.html' : `oculos-meta/${model.slug}/index.html`;
  const source = read(route);
  assert(Object.hasOwn(pages, route) && source.includes(model.name), `${route}: página individual ausente`);
  assert(source.includes('<h3 id="meta-variants-title">Gerações disponíveis</h3>'), `${route}: título das gerações ausente`);
  assert((source.match(/<dt>/g) || []).length === 5, `${route}: ficha Meta deve ter cinco dados do modelo`);
  if (['clubmaster', 'burbank'].includes(model.slug)) assert(source.includes('<dd>Sem câmera · linha Meta Audio</dd>'), `${route}: linha Meta Audio não deve prometer câmera`);
  assert(model.image.endsWith('.webp') && model.width >= 1400 && model.height >= 650, `${route}: imagem principal Meta deve ser WebP de alta resolução`);
  const gallery = source.match(/<div class="product-gallery-controls"[^>]*>([\s\S]*?)<\/div>/)?.[1] || '';
  const views = [...gallery.matchAll(/<img src="([^"]+)"/g)].map(([, image]) => image);
  assert(views.length === 6 && new Set(views).size === 6, `${route}: galeria Meta deve ter seis ângulos distintos`);
  for (const image of views) {
    assert(image.endsWith('.webp'), `${route}: ângulo Meta fora do formato WebP`);
    const imagePath = path.resolve(root, path.dirname(route), image);
    assert(fs.existsSync(imagePath) && fs.statSync(imagePath).size > 10000, `${route}: foto Meta ausente ou pequena demais`);
  }
  for (const variant of model.variants) {
    assert(source.includes(variant.reference), `${route}: referência confirmada ausente`);
    assert(Boolean(variant.generation) === source.includes(variant.generation || '__no_generation__'), `${route}: geração divergente`);
  }
}
let imageCount = 0;
const titles = new Set();
const descriptions = new Set();
const internalLinks = new Map();
for (const route of Object.keys(pages)) {
  const source = read(route);
  const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id);
  const pageDir = path.dirname(path.join(root, route));
  const destinations = new Set();
  internalLinks.set(route, destinations);
  assert(source.startsWith('<!doctype html>'), `${route}: doctype ausente`);
  assert(source.includes('<html lang="pt-BR">'), `${route}: idioma ausente`);
  assert(source.includes('name="viewport"'), `${route}: viewport ausente`);
  assert(new Set(ids).size === ids.length, `${route}: IDs duplicados`);
  assert((source.match(/<h1\b/g) || []).length === 1, `${route}: deve haver um h1 no HTML`);
  const headings = [...source.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)];
  const headingText = headings[0]?.[2].replace(/<[^>]+>/g, ' ');
  assert(/ótica em Joinville/i.test(headingText || ''), `${route}: h1 sem intenção local`);
  assert(!/aria-hidden="true"|class="(?:sr-only|visually-hidden)"/.test(headings[0]?.[0] || ''), `${route}: h1 local deve ser visível`);
  assert(headings.every((heading, index) => !index || Number(heading[1]) <= Number(headings[index - 1][1]) + 1), `${route}: salto de nível nos headings`);
  assert((source.match(/<main\b/g) || []).length === 1, `${route}: deve haver um main`);
  assert(source.includes('id="conteudo" tabindex="-1"'), `${route}: destino do skip link ausente`);
  assert(!source.includes('pupila-asset:') && !source.includes('data:image/'), `${route}: imagem inválida`);
  assert(!source.includes('data-whatsapp=') && !source.includes('href="#/'), `${route}: ação dependente do roteador antigo`);
  assert(!source.includes('modelos disponíveis') && !source.includes('revendedora autorizada') && !source.includes('melhor preço'), `${route}: promessa comercial sem confirmação`);
  const title = source.match(/<title>([^<]+)<\/title>/)?.[1];
  assert(title?.includes('Pupila'), `${route}: título ausente`);
  assert(!titles.has(title), `${route}: título duplicado`);
  titles.add(title);
  const description = source.match(/<meta name="description" content="([^"]+)"/)?.[1];
  assert(description?.length > 30 && description.length <= 160, `${route}: descrição inválida`);
  assert(!descriptions.has(description), `${route}: descrição duplicada`);
  descriptions.add(description);
  const canonical = [...source.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(([, href]) => href);
  const expectedUrl = config.siteUrl ? `${config.siteUrl.replace(/\/$/, '')}/${route.replace(/index\.html$/, '')}` : '';
  assert(route === '404.html' || !config.siteUrl ? canonical.length === 0 : canonical.length === 1 && canonical[0] === expectedUrl, `${route}: canonical divergente ou duplicado`);
  assert(/<meta name="robots" content="noindex, follow">/.test(source) === (route === '404.html'), `${route}: diretiva de indexação inesperada`);
  if (config.siteUrl && route !== '404.html') assert(source.includes('rel="canonical"') && source.includes('property="og:image"'), `${route}: SEO absoluto ausente`);
  for (const [tag] of source.matchAll(/<(?:img|iframe|script|link|a)\b[^>]*>/g)) {
    const attr = attributes(tag);
    if (tag.startsWith('<img')) {
      imageCount++;
      assert(attr.alt !== undefined && Number(attr.width) > 0 && Number(attr.height) > 0, `${route}: imagem sem alt/dimensões`);
    }
    if (tag.startsWith('<iframe')) {
      const url = new URL(attr.src);
      assert(['index.html', 'contato/index.html'].includes(route) && url.origin === 'https://www.google.com' && url.pathname === '/maps/embed' && url.searchParams.has('pb'), `${route}: mapa incorporado inválido`);
      assert(attr.title && attr.loading === 'lazy', `${route}: mapa sem título ou carregamento sob demanda`);
    }
    if (tag.startsWith('<a') && attr.href && /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(attr.href) && !attr.href.startsWith('tel:')) {
      const url = new URL(attr.href.replaceAll('&amp;', '&'), 'https://example.invalid');
      if (url.origin === 'https://wa.me') {
        const message = url.searchParams.get('text');
        assert(url.pathname === '/554734223223' && message?.startsWith('Olá!') && message.length >= 50, `${route}: WhatsApp sem número ou contexto válido`);
        assert(attr.target === '_blank' && /\bnoopener\b/.test(attr.rel || '') && /\bnoreferrer\b/.test(attr.rel || ''), `${route}: WhatsApp deve abrir em nova aba com proteção`);
      } else if (['https://www.instagram.com', 'https://www.facebook.com'].includes(url.origin)) {
        assert(['/oticapupilajoinville', '/oticapupilajoinville/'].includes(url.pathname), `${route}: rede social inesperada ${attr.href}`);
        assert(attr.target === '_blank' && /\bnoopener\b/.test(attr.rel || '') && /\bnoreferrer\b/.test(attr.rel || ''), `${route}: rede social deve abrir em nova aba com proteção`);
      } else {
        assert(url.origin === 'https://www.google.com' && url.pathname === '/maps/dir/', `${route}: destino externo inesperado ${attr.href}`);
        assert(url.searchParams.get('api') === '1' && url.searchParams.get('dir_action') === 'navigate' && /Ótica Pupila.*Abdon Batista, 59.*Joinville/.test(url.searchParams.get('destination')), `${route}: rota da loja inválida`);
        assert(attr.target === '_blank' && /\bnoopener\b/.test(attr.rel || '') && /\bnoreferrer\b/.test(attr.rel || ''), `${route}: link externo deve abrir em nova aba com proteção`);
      }
    }
    const refs = [attr.src, attr.href, ...(attr.srcset || '').split(',').map(value => value.trim().split(' ')[0])].filter(Boolean);
    for (const ref of refs) {
      if (/^(?:https?:|tel:|mailto:|data:)/.test(ref)) continue;
      const [pathname, fragment] = ref.split('#');
      const localPath = siteBasePath && pathname.startsWith(`${siteBasePath}/`) ? pathname.slice(siteBasePath.length) : pathname;
      let target = localPath.startsWith('/') ? path.resolve(root, `.${localPath.split('?')[0]}`) : path.resolve(pageDir, localPath.split('?')[0] || path.basename(route));
      if (!pathname) target = path.join(root, route);
      else if (pathname.endsWith('/')) target = path.join(target, 'index.html');
      if (tag.startsWith('<a') && !fragment && target.endsWith('.html')) destinations.add(path.relative(root, target).split(path.sep).join('/'));
      assert(fs.existsSync(target), `${route}: recurso inexistente ${ref}`);
      if (fragment && fs.existsSync(target) && target.endsWith('.html')) assert(read(path.relative(root, target)).includes(`id="${fragment}"`), `${route}: âncora inexistente ${ref}`);
    }
  }
  if (productRoutes.has(route)) {
    assert(source.includes('id="produto-avaliacoes"') && source.includes('id="produto-perguntas"'), `${route}: avaliações ou FAQ de produto ausentes`);
  }
}
for (const [category, cardCount] of [['oculos-de-grau', 12], ['oculos-de-sol', 6]]) {
  const source = read(`${category}/index.html`);
  const categoryProducts = products.filter(product => product.categories.includes(category));
  const expectedSlugs = categoryProducts.filter(product => product.route.startsWith(`${category}/`)).map(product => product.slug).sort();
  const publishedSlugs = fs.readdirSync(path.join(root, category)).filter(slug => fs.existsSync(path.join(root, category, slug, 'index.html'))).sort();
  assert(JSON.stringify(publishedSlugs) === JSON.stringify(expectedSlugs), `${category}: fichas ausentes ou excedentes`);
  assert((source.match(/\bdata-catalog-card\b/g) || []).length === cardCount, `${category}: quantidade de cartões inesperada`);
  assert((source.match(/\bdata-catalog-brand-option=/g) || []).length === cardCount + 1, `${category}: quantidade de marcas inesperada`);
  assert(categoryProducts.every(product => source.includes(`<h3>${product.brand}</h3>`)), `${category}: título do cartão deve exibir a marca`);
  assert(source.includes('eyewear-photo-space'), `${category}: espaço da foto ausente`);
  assert(['todos', 'feminino', 'masculino'].every(audience => source.includes(`data-catalog-filter="${audience}"`)) && source.includes('data-catalog-brand'), `${category}: filtros ausentes`);
  const selectionLink = source.match(/<a[^>]+href="(https:\/\/wa\.me\/[^"]+)"[^>]*>Consultar a seleção/);
  assert(selectionLink && !source.includes('Planeje sua visita'), `${category}: ação do catálogo inválida`);
}
const catalogPhotos = new Set();
for (const product of products) {
  const route = `${product.route}/index.html`;
  const source = read(route);
  assert(source.includes(`<h1 id="product-title">${product.brand}`) && source.includes('Ficha do modelo') && product.views.length >= 3, `${route}: marca, ficha ou ângulos ausentes`);
  for (const { image, alt } of product.views) {
    if (image.startsWith('assets/catalogo/')) catalogPhotos.add(image);
    const bytes = fs.readFileSync(path.join(root, image));
    assert(image.endsWith('.webp') && bytes.subarray(8, 12).toString() === 'WEBP' && bytes.length < 100000 && alt, `${route}: foto inválida ou pesada`);
  }
}
for (const file of fs.readdirSync(path.join(root, 'assets/catalogo'), { recursive: true })) {
  if (file.endsWith('.webp')) assert(catalogPhotos.has(`assets/catalogo/${file.split(path.sep).join('/')}`), `foto de armação removida ainda presente: ${file}`);
}
for (const [, file] of read('assets/site.css').matchAll(/url\('([^']+)'\)/g)) assert(fs.existsSync(path.join(root, 'assets', file)), `recurso CSS ausente: ${file}`);
assert(read('assets/site.css').includes('prefers-reduced-motion: reduce'), 'movimento reduzido ausente');
assert(read('lentes/essilor/index.html').includes('Essilor Varilux Especialista Select 2026'), 'certificação ausente');
const home = read('index.html');
assert(home.includes('home-select-section'), 'destaque Select ausente na home');
assert(home.includes('id="avaliacoes" data-carousel data-carousel-autoplay') && home.includes('faq-list'), 'carrossel de avaliações ou FAQ ausente na home');
assert(home.includes('class="location-map"') && home.includes('Seleção do Google'), 'mapa ou fonte das avaliações ausente na home');
assert(home.indexOf('class="faq-list"') < home.indexOf('id="marcas-de-oculos"') && home.indexOf('id="marcas-de-oculos"') < home.indexOf('class="location-map"'), 'faixa de marcas fora da posição na home');
const eyewearRoutes = new Set(['index.html', 'oculos-de-grau/index.html', 'oculos-de-sol/index.html', ...products.map(product => `${product.route}/index.html`), ...metaCatalog.map(model => `oculos-meta/${model.slug}/index.html`)]);
for (const route of Object.keys(pages)) {
  const logos = [...read(route).matchAll(/<img src="[^"]*assets\/marcas\/([^"]+)"/g)].map(([, file]) => file);
  assert(logos.length === (eyewearRoutes.has(route) ? 20 : 0) && logos.length === new Set(logos).size, `${route}: seleção de logos inesperada`);
}
assert(home.includes('class="hero-photo-mobile"') && home.includes('data-sunglasses') && home.includes('assets/models/tommy-hilfiger-th2185s-navy-poster.png'), 'hero responsivo com óculos 3D ausente');
assert(!home.includes('class="hero-model"'), 'bloco 3D redundante ainda presente na home');
assert(fs.existsSync(path.join(root, 'assets/models/tommy-hilfiger-th2185s.glb')) && fs.statSync(path.join(root, 'assets/models/tommy-hilfiger-th2185s.glb')).size > 100000, 'modelo 3D Tommy Hilfiger ausente ou inválido');
assert(fs.existsSync(path.join(root, 'assets/models/tommy-hilfiger-th2185s-navy-poster.png')) && read('assets/sunglasses.js').includes('assets/models/tommy-hilfiger-th2185s.glb'), 'poster ou referência do modelo Tommy Hilfiger ausente');
assert(read('assets/sunglasses.js').includes("'(min-width: 651px) and (hover: hover) and (pointer: fine)'"), 'modelo 3D deve carregar apenas no desktop');
assert(!read('assets/sunglasses.js').includes('camera-controls'), 'modelo 3D não deve permitir arraste');
const contactPage = read('contato/index.html');
assert(contactPage.includes('Falar pelo WhatsApp') && contactPage.includes('class="location-map contact-map"') && contactPage.includes('Traçar rota até a loja'), 'mapa, rota ou atendimento ausente em Contato');
const watchPage = read('relogios/index.html');
assert((watchPage.match(/class="watch-card(?: watch-card-featured)?"/g) || []).length === 21, 'seleção de relógios incompleta');
assert(['Orient', 'Lince', 'X-Games'].every(brand => watchPage.includes(`<h2 id="watch-${brand.toLowerCase()}-title">${brand}</h2>`)), 'marcas de relógios ausentes');
const jewelryPage = read('semijoias/index.html');
const jewelryMain = jewelryPage.split('<main id="conteudo" tabindex="-1">')[1].split('</main>')[0];
assert(!jewelryMain.includes('<img'), 'a página de semijoias não deve usar fotografias');
assert((jewelryMain.match(/class="jewelry-number"/g) || []).length === 8, 'a página de semijoias deve apresentar oito categorias');
assert(['Berloques', 'Pulseiras', 'Correntes', 'Colares', 'Joias de pedras naturais', 'Brincos', 'Prata', 'Ouro sob encomenda'].every(item => jewelryMain.includes(item)), 'categorias de semijoias incompletas');
assert(!jewelryMain.includes('produto-avaliacoes') && !jewelryMain.includes('carousel-question'), 'a página informativa de semijoias não deve incluir avaliações ou FAQ de produto');
for (const file of fs.readdirSync(path.join(root, 'assets/relogios'))) {
  const bytes = fs.readFileSync(path.join(root, 'assets/relogios', file));
  if (file.endsWith('.webp')) assert(bytes.subarray(8, 12).toString() === 'WEBP' && bytes.length < 100000, `foto de relógio inválida ou pesada: ${file}`);
}
const faqPage = read('perguntas-frequentes/index.html').split('class="wrap faq-full"')[1].split('</main>')[0];
const faqQuestions = [...faqPage.matchAll(/<summary>([^<]+)/g)].map(([, question]) => question);
assert(faqQuestions.length === 33 && new Set(faqQuestions).size === 33, 'o FAQ deve reunir exatamente 33 perguntas diferentes');
for (const route of productRoutes) {
  const source = read(route);
  const reviewSection = source.split('id="produto-avaliacoes"')[1].split('</section>')[0];
  assert((reviewSection.match(/<blockquote>/g) || []).length === 5, `${route}: cinco avaliações esperadas`);
  const questions = [...source.matchAll(/<article class="carousel-question"><h3>([^<]+)/g)].map(([, question]) => question);
  assert(questions.length >= 5 && questions.every(question => faqQuestions.includes(question)), `${route}: perguntas de produto fora do FAQ central`);
}
const lenses = read('lentes/index.html');
assert(lenses.indexOf('Como funciona o atendimento.') < lenses.indexOf('UM RECONHECIMENTO DA ESSILORLUXOTTICA') && lenses.indexOf('UM RECONHECIMENTO DA ESSILORLUXOTTICA') < lenses.indexOf('Três referências em lentes.'), 'ordem editorial de lentes alterada');
assert(lenses.includes('Comparação conceitual') && lenses.includes('lens-comparison-range') && lenses.includes('Filtro de luz azul'), 'guia de tecnologias ausente');
assert(!lenses.includes('TAMBÉM NA PUPILA'), 'chamada de contato indevida na página de óculos');
assert(read('lentes/contato/index.html').includes('não são realizados na loja'), 'limite do atendimento ausente');
assert(['lentes/index.html','lentes/hoya/index.html','lentes/zeiss/index.html','lentes/essilor/index.html'].every(route => read(route).toLowerCase().includes('lentes multifocais progressivas')), 'terminologia multifocal ausente');
for (const file of ['essilor-select-2026-800.webp','essilor-select-2026-1600.webp']) assert(fs.statSync(path.join(root, 'assets/lenses', file)).size <= 200000, `${file}: certificado muito grande`);
assert(fs.statSync(path.join(root, 'assets/logo-meta-small.webp')).size <= 15000, 'logo Meta muito grande');
assert(fs.statSync(path.join(root, 'assets/image-03-480.webp')).size <= 120000, 'fachada móvel muito grande');
if (config.siteUrl) {
  const sitemap = read('sitemap.xml');
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
  const expectedUrls = Object.keys(pages).filter(route => route !== '404.html').map(route => `${config.siteUrl.replace(/\/$/, '')}/${route.replace(/index\.html$/, '')}`);
  assert(urls.length === expectedUrls.length && new Set(urls).size === urls.length && urls.every(url => expectedUrls.includes(url)), 'sitemap deve conter exatamente as páginas canônicas, sem 404 ou duplicatas');
  assert(read('robots.txt') === `User-agent: *\nAllow: /\nSitemap: ${config.siteUrl.replace(/\/$/, '')}/sitemap.xml\n`, 'robots deve permitir rastreamento e indicar sitemap correto');
  for (const route of Object.keys(pages).filter(route => route !== '404.html')) assert(sitemap.includes(`${config.siteUrl.replace(/\/$/,'')}/${route.replace('index.html','')}`), `${route}: ausente no sitemap`);
} else assert(!fs.existsSync(path.join(root, 'sitemap.xml')), 'sitemap não pode inventar domínio');
const reachable = new Set(['index.html']);
for (const route of reachable) for (const destination of internalLinks.get(route) || []) if (Object.hasOwn(pages, destination)) reachable.add(destination);
assert(Object.keys(pages).filter(route => route !== '404.html').every(route => reachable.has(route)), 'há página pública sem caminho de links rastreáveis a partir da home');
if (failures.length) { console.error(failures.map(message => `✗ ${message}`).join('\n')); process.exitCode = 1; }
else console.log(`✓ ${Object.keys(pages).length} páginas HTML, ${imageCount} imagens, metadados, links e recursos verificados`);
