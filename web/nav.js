// Menú común a todas las páginas. Para añadir un apartado nuevo, añade una línea a PAGINAS.
(() => {
  const PAGINAS = [
    ['index.html',           'Inicio'],
    ['fichas.html',          'Fichas'],
    ['ficha.html',           'Crear / editar'],
    ['especies.html',        'Especies'],
    ['caracteristicas.html', 'Características'],
    ['fotos.html',           'Fotos'],
    ['registro.html',              'Eventos'],
  ];
  const actual = location.pathname.split('/').pop() || 'index.html';
  const nav = document.createElement('nav'); nav.id = 'menu'; nav.setAttribute('aria-label', 'Secciones');
  let activa = null;
  for (const [href, texto] of PAGINAS) {
    const a = document.createElement('a'); a.href = href; a.textContent = texto;
    if (href === actual) { a.className = 'activa'; a.setAttribute('aria-current', 'page'); activa = a; }
    nav.appendChild(a);
  }
  const header = document.querySelector('header');
  const h1 = header.querySelector('h1');
  const logo = document.createElement('a'); logo.href = 'index.html'; logo.textContent = 'Bonsái';
  h1.replaceChildren(logo);
  h1.after(nav);
  if (activa) nav.scrollLeft = activa.offsetLeft - nav.offsetLeft - 16;
})();
