// Visor de un bonsai: foto principal, resumen de cuidados, ficha (con la especie) y línea de tiempo.
// Solo lee datos. Se usa desde fichas.html: Visor.mostrar({ sb, bonsai, especie, zonas, ficha, contenedor }).
const Visor = (() => {
  const BUCKET = 'fotos';
  const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const PODAS = ['Poda estructural', 'Poda mantenimiento', 'Pinzado', 'Corte raíz', 'Alambrado'];
  const FILTROS = [
    ['todo', 'Todo'], ['foto', 'Fotos'], ['riego', 'Riego'], ['abono', 'Abono'], ['poda', 'Poda y diseño'],
    ['salud', 'Salud'], ['medida', 'Medidas'], ['otro', 'Otros'],
  ];
  const MESES_POR_TANDA = 12;
  const TAXONOMIA = [
    ['reino', 'Reino'], ['filo', 'Filo (división)'], ['clase', 'Clase'], ['orden', 'Orden'], ['familia', 'Familia'],
    ['genero', 'Género'], ['epiteto_especifico', 'Epíteto específico'], ['autoria', 'Autoría'], ['cultivar', 'Cultivar'],
  ];
  // Mismas etiquetas que caracteristicas.html. Un campo nuevo allí se añade también aquí.
  const rango = (a, b) => c => c[a] ? (c[a] === c[b] ? MESES[c[a] - 1] : `de ${MESES[c[a] - 1]} a ${MESES[c[b] - 1]}`) : null;
  const CARACT = [
    ['Hoja', [
      ['follaje', 'Duración del follaje'], ['division_limbo', 'División del limbo'], ['incision_limbo', 'Incisión del limbo'],
      ['forma_hoja', 'Forma general'], ['nervadura', 'Nervadura'], ['apice_hoja', 'Ápice'], ['base_hoja', 'Base'],
      ['borde_hoja', 'Borde o margen'], ['insercion_hoja', 'Pecíolo e inserción'], ['disposicion_hojas', 'Disposición en el tallo'],
      ['consistencia_hoja', 'Textura y consistencia'], ['indumento_hoja', 'Superficie (indumento)'],
      ['funcion_hoja', 'Función (hojas modificadas)'], ['color_hoja', 'Color de la hoja'], ['color_otono', 'Color en otoño']]],
    ['Tronco y porte', [
      ['color_corteza', 'Color de la corteza'], ['textura_corteza', 'Textura de la corteza'], ['porte', 'Porte'],
      ['velocidad_crecimiento', 'Velocidad de crecimiento']]],
    ['Flor y fruto', [
      ['color_flor', 'Color de la flor'], [rango('floracion_desde', 'floracion_hasta'), 'Floración'], ['fruto', 'Fruto']]],
    ['Cultivo', [
      ['luz', 'Luz'], ['necesidad_riego', 'Necesidad de riego'], ['tolerancia_poda', 'Tolerancia a la poda'],
      [c => c.temp_min_c != null ? num(c.temp_min_c) + ' °C' : null, 'Temperatura mínima'],
      [rango('trasplante_desde', 'trasplante_hasta'), 'Trasplante'], ['plagas_comunes', 'Plagas comunes'],
      ['estilos_recomendados', 'Estilos recomendados']]],
    ['Otros datos', [['descripcion', 'Descripción'], ['fuente', 'Fuente de la información']]],
  ];
  let turno = 0;            // descarta respuestas de un bonsai que ya no está seleccionado
  let pestana = 'historial', filtro = 'todo';

  // ---------- utilidades ----------
  function el(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }
  const diaMadrid = ts => new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
  const horaMadrid = ts => new Date(ts).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
  const num = v => Number(v).toLocaleString('es-ES');
  const corta = d => d.split('-').reverse().join('/');                 // AAAA-MM-DD -> DD/MM/AAAA
  const utc = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  function hace(d) {
    const n = Math.round((utc(diaMadrid(Date.now())) - utc(d)) / 864e5);
    if (n === 0) return 'hoy';
    if (n === 1) return 'ayer';
    if (n < 0) return corta(d);
    return n < 60 ? `hace ${n} días` : `hace ${Math.floor(n / 30.44)} meses`;
  }
  function categoria(tipo) {
    if (tipo === 'Riego') return 'riego';
    if (tipo === 'Abono') return 'abono';
    if (tipo === 'Medida') return 'medida';
    if (tipo === 'Enfermedad' || tipo === 'Tratamiento') return 'salud';
    if (PODAS.includes(tipo)) return 'poda';
    return 'otro';
  }
  function medidas(e) {
    return [['Altura', e.altura_cm], ['Ancho', e.ancho_cm], ['Tronco', e.grosor_tronco_cm]]
      .filter(([, v]) => v != null).map(([k, v]) => `${k} ${num(v)} cm`).join(' · ');
  }
  function describir(e) {
    if (e.tipo === 'Riego') {
      return e.metodo === 'Manual' ? `Manual, a las ${horaMadrid(e.fecha)}` : `Automático, ${e.num_riegos} al día`;
    }
    if (e.tipo === 'Abono') return `${e.composicion} · ${num(e.abono_ml_l)} ml/l`;
    if (e.tipo === 'Tratamiento') return `${e.producto} · cantidad ${num(e.tratamiento_cantidad)}`;
    if (e.tipo === 'Medida') return medidas(e);
    return '';
  }

  // ---------- datos ----------
  async function todas(consulta) {          // Supabase devuelve como mucho 1000 filas por petición
    const filas = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await consulta().range(desde, desde + 999);
      if (error) throw error;
      filas.push(...data);
      if (data.length < 1000) return filas;
    }
  }
  async function cargar(sb, id, especieId) {
    const [eventos, fotos, zonas, caract] = await Promise.all([
      todas(() => sb.from('eventos').select('*').eq('bonsai_id', id).order('fecha', { ascending: false }).order('id')),
      todas(() => sb.from('fotos').select('id,numero,fecha_foto,ruta_storage,ruta_original,ancho,alto')
        .eq('bonsai_id', id).order('fecha_foto', { ascending: false }).order('numero', { ascending: false })),
      todas(() => sb.from('bonsai_zona').select('zona_id,desde,hasta').eq('bonsai_id', id).order('desde')),
      // si fallan las características, el resto se ve igual
      sb.from('especie_caracteristicas').select('*').eq('especie_id', especieId).maybeSingle(),
    ]);
    if (fotos.length) {                    // bucket privado: URLs firmadas de 1 hora
      const urls = new Map();
      for (let i = 0; i < fotos.length; i += 100) {
        const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(fotos.slice(i, i + 100).map(f => f.ruta_storage), 3600);
        if (error) throw error;
        data.forEach(u => { if (u.signedUrl) urls.set(u.path, u.signedUrl); });
      }
      fotos.forEach(f => { f.url = urls.get(f.ruta_storage); f.dia = diaMadrid(f.fecha_foto); });
    }
    return { eventos, fotos, zonas, caract };
  }

  // Convierte eventos, fotos e hitos en entradas {dia, cat, titulo, texto, notas, foto}
  function entradas(d, bonsai, nombresZona) {
    const lista = [], autos = new Map();
    for (const e of d.eventos) {
      const dia = e.dia || diaMadrid(e.fecha);
      if (e.tipo === 'Riego' && e.metodo === 'Automático') {
        // los días de un mismo periodo se resumen en una línea por mes
        const k = [e.lote_id || 'suelto', dia.slice(0, 7), e.num_riegos, e.notas || ''].join('|');
        if (!autos.has(k)) autos.set(k, { ev: e, dias: [] });
        autos.get(k).dias.push(dia);
        continue;
      }
      lista.push({ dia, orden: e.fecha, cat: categoria(e.tipo), titulo: e.tipo, texto: describir(e), notas: e.notas });
    }
    for (const { ev, dias } of autos.values()) {
      dias.sort();
      const ini = dias[0], fin = dias[dias.length - 1];
      const rango = ini === fin ? '' : ` · del ${+ini.slice(8)} al ${+fin.slice(8)} (${dias.length} días)`;
      lista.push({ dia: fin, orden: fin, cat: 'riego', titulo: 'Riego', texto: describir(ev) + rango, notas: ev.notas });
    }
    for (const f of d.fotos) lista.push({ dia: f.dia, orden: f.fecha_foto, cat: 'foto', foto: f });
    for (const z of d.zonas) {
      lista.push({ dia: z.desde, orden: z.desde, cat: 'otro', titulo: 'Cambio de zona', texto: nombresZona.get(z.zona_id) || '' });
    }
    if (bonsai.fecha_adquisicion) {
      lista.push({ dia: bonsai.fecha_adquisicion, orden: '', cat: 'otro', titulo: 'Adquisición',
        texto: [bonsai.origen, bonsai.lugar_adquisicion].filter(Boolean).join(' · ') });
    }
    if (bonsai.fecha_baja) {
      lista.push({ dia: bonsai.fecha_baja, orden: '~', cat: 'otro', titulo: 'Baja: ' + bonsai.tipo_baja, texto: bonsai.detalle_baja || '' });
    }
    return lista.sort((a, b) => b.dia.localeCompare(a.dia) || String(b.orden).localeCompare(String(a.orden)));
  }

  // ---------- visor de fotos a pantalla completa ----------
  let dlg = null, album = [], pos = 0;
  function crearDialogo() {
    dlg = el('dialog'); dlg.id = 'lupa'; dlg.setAttribute('aria-label', 'Foto ampliada');
    const img = el('img'), pie = el('div', 'pie'), texto = el('span');
    const boton = (t, etiqueta, accion) => {
      const b = el('button', 'quitar', t); b.type = 'button'; b.setAttribute('aria-label', etiqueta); b.onclick = accion; return b;
    };
    pie.append(boton('‹', 'Foto más reciente', () => mover(-1)), texto,
      boton('›', 'Foto más antigua', () => mover(1)), boton('✕', 'Cerrar', () => dlg.close()));
    dlg.append(img, pie);
    dlg.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowLeft') mover(-1);
      if (ev.key === 'ArrowRight') mover(1);
    });
    dlg.addEventListener('click', ev => { if (ev.target === dlg) dlg.close(); });
    let x0 = null;
    img.addEventListener('touchstart', ev => { x0 = ev.touches[0].clientX; }, { passive: true });
    img.addEventListener('touchend', ev => {
      if (x0 === null) return;
      const dx = ev.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) mover(dx < 0 ? 1 : -1);
    });
    document.body.appendChild(dlg);
  }
  function pintarFoto() {
    const f = album[pos];
    dlg.querySelector('img').src = f.url;
    dlg.querySelector('img').alt = `Foto nº ${f.numero}`;
    dlg.querySelector('.pie span').textContent = `${corta(f.dia)} · nº ${f.numero} · ${pos + 1} de ${album.length}`;
  }
  function mover(paso) { pos = (pos + paso + album.length) % album.length; pintarFoto(); }
  function miniatura(f, fotos, clase) {
    const a = el('a', clase); a.href = f.url || '#';
    const img = el('img'); img.src = f.url || ''; img.loading = 'lazy'; img.alt = `Foto nº ${f.numero} del ${corta(f.dia)}`;
    a.appendChild(img);
    a.addEventListener('click', ev => {
      ev.preventDefault();
      if (!dlg) crearDialogo();
      album = fotos; pos = fotos.indexOf(f); pintarFoto(); dlg.showModal();
    });
    return a;
  }

  // ---------- pintado ----------
  function resumen(d) {
    const caja = el('div', 'v-resumen');
    const dato = (titulo, valor, sub) => {
      const t = el('div', 'v-dato'); t.append(el('span', 'v-rot', titulo), el('strong', '', valor));
      if (sub) t.appendChild(el('span', 'v-sub', sub));
      caja.appendChild(t);
    };
    const hoy = diaMadrid(Date.now());
    const ultimo = pred => d.eventos.find(e => (e.dia || diaMadrid(e.fecha)) <= hoy && pred(e));   // ya vienen de más nuevo a más viejo
    const dia = e => e.dia || diaMadrid(e.fecha);
    const riego = ultimo(e => e.tipo === 'Riego');
    dato('Último riego', riego ? hace(dia(riego)) : 'Sin registros', riego && `${corta(dia(riego))} · ${riego.metodo}`);
    const abono = ultimo(e => e.tipo === 'Abono');
    dato('Último abono', abono ? hace(dia(abono)) : 'Sin registros', abono && `${abono.composicion} · ${num(abono.abono_ml_l)} ml/l`);
    const poda = ultimo(e => PODAS.includes(e.tipo));
    dato('Última poda o diseño', poda ? hace(dia(poda)) : 'Sin registros', poda && `${poda.tipo} · ${corta(dia(poda))}`);
    // cada medida por separado: la última anotada de cada una
    const ult = {};
    ['altura_cm', 'ancho_cm', 'grosor_tronco_cm'].forEach(c => { const e = ultimo(x => x[c] != null); if (e) ult[c] = e; });
    const valores = {}; Object.entries(ult).forEach(([c, e]) => { valores[c] = e[c]; });
    const fechas = Object.values(ult).map(dia).sort();
    dato('Medidas', fechas.length ? medidas(valores) : 'Sin registros', fechas.length ? corta(fechas[fechas.length - 1]) : null);
    return caja;
  }

  function lineaDeTiempo(todasEntradas, fotos) {
    const caja = el('div'), chips = el('div', 'v-chips'), cuerpo = el('div');
    let meses = MESES_POR_TANDA;
    const hay = k => k === 'todo' || todasEntradas.some(x => x.cat === k);
    if (!hay(filtro)) filtro = 'todo';
    const pintar = () => {
      chips.querySelectorAll('button').forEach(b => {
        const activo = b.dataset.f === filtro;
        b.classList.toggle('sec', !activo); b.setAttribute('aria-pressed', activo);
      });
      cuerpo.replaceChildren();
      const porMes = new Map();
      todasEntradas.filter(x => filtro === 'todo' || x.cat === filtro).forEach(x => {
        const m = x.dia.slice(0, 7);
        if (!porMes.has(m)) porMes.set(m, new Map());
        const dias = porMes.get(m);
        if (!dias.has(x.dia)) dias.set(x.dia, []);
        dias.get(x.dia).push(x);
      });
      if (!porMes.size) cuerpo.appendChild(el('p', 'nota', 'Todavía no hay eventos ni fotos de este bonsai.'));
      [...porMes].slice(0, meses).forEach(([m, dias]) => {
        cuerpo.appendChild(el('h3', 'v-mes', `${MESES[+m.slice(5) - 1]} ${m.slice(0, 4)}`));
        const ul = el('ol', 'v-linea');
        dias.forEach((items, dia) => {
          const li = el('li'); li.appendChild(el('div', 'v-dia', corta(dia)));
          items.filter(x => !x.foto).forEach(x => {
            const p = el('div', 'v-ev v-' + x.cat);
            p.appendChild(el('strong', '', x.titulo));
            if (x.texto) p.appendChild(el('span', '', x.texto));
            if (x.notas) p.appendChild(el('span', 'v-notas', x.notas));
            li.appendChild(p);
          });
          const fs = items.filter(x => x.foto);
          if (fs.length) {
            const g = el('div', 'v-fotos');
            fs.forEach(x => g.appendChild(miniatura(x.foto, fotos, 'v-mini')));
            li.appendChild(g);
          }
          ul.appendChild(li);
        });
        cuerpo.appendChild(ul);
      });
      if (porMes.size > meses) {
        const mas = el('button', 'sec', 'Ver meses anteriores'); mas.type = 'button';
        mas.onclick = () => { meses += MESES_POR_TANDA; pintar(); };
        cuerpo.appendChild(mas);
      }
    };
    FILTROS.filter(([k]) => hay(k)).forEach(([k, t]) => {
      const b = el('button', 'sec', t); b.type = 'button'; b.dataset.f = k;
      b.onclick = () => { filtro = k; meses = MESES_POR_TANDA; pintar(); };
      chips.appendChild(b);
    });
    if (todasEntradas.length) caja.appendChild(chips);
    caja.appendChild(cuerpo); pintar();
    return caja;
  }

  // ---------- especie ----------
  function datos(pares) {                 // lista de [etiqueta, valor]; los vacíos no salen
    const dl = el('dl', 'datos');
    pares.filter(([, v]) => v !== null && v !== undefined && v !== '').forEach(([k, v]) => {
      const par = el('div', String(v).length > 60 ? 'v-largo' : '');
      par.append(el('dt', '', k), el('dd', '', String(v))); dl.appendChild(par);
    });
    return dl;
  }
  function seccionEspecie(especie, caract) {
    const caja = el('div');
    if (!especie) return caja;
    caja.append(el('h3', 'v-titulo', 'Clasificación de la especie'), datos(TAXONOMIA.map(([c, t]) => [t, especie[c]])),
      el('h3', 'v-titulo', 'Características de la especie'));
    if (caract.error) {
      caja.appendChild(el('p', 'v-error', 'No se pudieron cargar las características: ' + caract.error.message));
      return caja;
    }
    const c = caract.data || {};
    let alguna = false;
    CARACT.forEach(([grupo, campos]) => {
      const dl = datos(campos.map(([col, t]) => [t, typeof col === 'function' ? col(c) : c[col]]));
      if (!dl.children.length) return;
      alguna = true;
      caja.append(el('h4', 'v-grupo', grupo), dl);
    });
    if (!alguna) caja.appendChild(el('p', 'nota', 'Esta especie todavía no tiene características anotadas.'));
    return caja;
  }

  async function mostrar({ sb, bonsai, especie, zonas, ficha, contenedor }) {
    const mio = ++turno;
    contenedor.replaceChildren(el('p', 'nota', 'Cargando historial…'));
    let d = null, fallo = null;
    try { d = await cargar(sb, bonsai.id, bonsai.especie_id); } catch (e) { fallo = e; }
    if (mio !== turno) return;
    if (fallo) {                                           // la ficha se ve aunque falle el historial
      const p = el('p', 'v-error', 'No se pudo cargar el historial: ' + (fallo.message || fallo));
      contenedor.replaceChildren(p, ficha);
      return;
    }
    ficha.appendChild(seccionEspecie(especie, d.caract));
    const nombres = new Map(zonas.map(z => [z.id, z.nombre]));
    const cabecera = el('div', 'v-cabecera');
    const portada = d.fotos.find(f => f.url);
    if (portada) {
      const fig = el('figure', 'v-portada');
      fig.append(miniatura(portada, d.fotos, ''), el('figcaption', 'nota',
        `${corta(portada.dia)} · ${d.fotos.length} ${d.fotos.length === 1 ? 'foto' : 'fotos'}`));
      cabecera.appendChild(fig);
    }
    cabecera.appendChild(resumen(d));

    const pestanas = el('div', 'v-pestanas');
    const panel = el('div');
    const historial = lineaDeTiempo(entradas(d, bonsai, nombres), d.fotos);
    const ver = p => {
      pestana = p;
      pestanas.querySelectorAll('button').forEach(b => {
        b.classList.toggle('sec', b.dataset.p !== p); b.setAttribute('aria-pressed', b.dataset.p === p);
      });
      panel.replaceChildren(p === 'ficha' ? ficha : historial);
    };
    [['historial', 'Línea de tiempo'], ['ficha', 'Ficha']].forEach(([k, t]) => {
      const b = el('button', 'sec', t); b.type = 'button'; b.dataset.p = k; b.onclick = () => ver(k); pestanas.appendChild(b);
    });
    contenedor.replaceChildren(cabecera, pestanas, panel);
    ver(pestana);
  }
  return { mostrar };
})();
