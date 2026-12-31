// El avatar: animaciones, gestos, bailes y ratón. No sabe nada del chat.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { adaptar } from './adaptar.js';
import { crearBoca, FORMAS } from './boca.js';

export function crearAvatar({ lienzo, avatar, bailes, alClic, alRetrato }) {
  // ---------- Avatar: reproduce los clips que ya trae el modelo ----------
  const FPS = 30;

  const render = new THREE.WebGLRenderer({ canvas: lienzo, alpha: true, antialias: true, preserveDrawingBuffer: true });
  render.setPixelRatio(window.devicePixelRatio);
  render.setSize(lienzo.clientWidth, lienzo.clientHeight, false);
  render.setClearColor(0x000000, 0);
  const escena = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(24, lienzo.clientWidth / lienzo.clientHeight, 0.01, 50);
  escena.add(new THREE.HemisphereLight(0xffffff, 0xd8dcea, 2.4));
  const sol = new THREE.DirectionalLight(0xffffff, 1.4);
  sol.position.set(1, 2, 3);
  escena.add(sol);

  let mezclador = null;
  let actual = null;
  let clips = {};
  let modelo = null;
  let compania = null;  // El humo sigue vivo en los bailes prestados de otro modelo.
  let texturas = [];    // Las que corren solas: { textura, velocidad }.

  function animar(nombre, repetir) {
    const nueva = clips[nombre];
    if (!nueva || nueva === actual) return;
    nueva.reset().setLoop(repetir ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    nueva.clampWhenFinished = true;
    nueva.play();
    if (actual) nueva.crossFadeFrom(actual, 0.25);
    if (compania) {
      if (nueva.prestado) compania.reset().fadeIn(0.25).play();
      else compania.fadeOut(0.25);
    }
    actual = nueva;
  }

  // ---------- Gestos: usa las expresiones que ya trae el modelo ----------
  const CARA = /^(?:gesture|talk|close)\d+$|^(?:blink|look)[A-Z]?|^(?:aa|ih|ou|ee|oh|happy|angry|sad|relaxed|surprised)$/;
  const caras = []; // { valores, indices } de cada malla con expresiones.
  let gesto = null;
  let hastaGesto = 0;

  function ponerGesto(nombre, segundos = 6) {
    gesto = avatar.gestos?.[nombre] || null;
    hastaGesto = performance.now() + segundos * 1000;
    conversado = null;
  }

  // La animación escribe la cara en cada fotograma; el gesto va encima y luego se devuelve.
  // Al hablar, cada «gestureNN» se cambia por su «talkNN»: los mismos ojos con la boca en
  // reposo, para sumarle encima la forma de cada vocal.
  const boca = crearBoca();
  let conversado = null; // El gesto con el que ya ha hablado: al callar sigue con la boca cerrada.
  function conGesto(avanzar, paso = 0, quieta = false) {
    for (const c of caras) if (c.antes) { c.indices.forEach((i, k) => { c.valores[i] = c.antes[k]; }); c.antes = null; }
    avanzar();
    if (gesto && performance.now() > hastaGesto) gesto = null;
    const habla = quieta ? null : boca.mover(performance.now(), paso);
    if (habla) conversado = gesto;
    // La animación de hablar trae su propia boca, que no va con lo que dice: manda esta.
    if (!gesto && !habla && actual !== clips[avatar.animaciones.hablar]) return;
    const pedido = gesto;
    for (const c of caras) {
      // Animaciones como saludar o reír ya ponen un gesto: al hablar cuenta como si lo fuera.
      const gesto = pedido || (habla ? Object.keys(c.nombres).find((n) => /^gesture/.test(n) && c.valores[c.nombres[n]] > 0.5) : null);
      const hablado = !quieta && gesto && (habla || conversado === gesto) ? c.nombres[gesto.replace(/^gesture/, 'talk')] : undefined;
      const elegido = hablado ?? c.nombres[gesto];
      if (gesto && elegido === undefined) continue;
      c.antes = c.indices.map((i) => c.valores[i]);
      if (gesto) for (const i of c.indices) c.valores[i] = i === elegido ? 1 : 0;
      else for (const f of Object.values(FORMAS)) if (c.nombres[f] !== undefined) c.valores[c.nombres[f]] = 0;
      const vocal = habla && c.nombres[habla.forma];
      if (vocal !== undefined && vocal !== null && (!gesto || hablado !== undefined)) c.valores[vocal] = habla.abierta * (avatar.apertura || 1);
    }
  }

  // ---------- Bailes ----------
  let bailando = null;
  let finBaile = null;

  let esqueleto = null;
  // Un baile puede venir de otro modelo con los mismos huesos: { modelo, animacion }.
  async function prestado({ modelo: otro, animacion }) {
    const nombre = `${otro}#${animacion}`;
    if (!clips[nombre]) {
      const mio = modelo;
      const { scene, animations } = await new GLTFLoader().loadAsync(otro);
      desechar(scene);
      const clip = animations.find((a) => a.name === animacion);
      if (!clip || mio !== modelo) return null;
      const siempre = avatar.animaciones.siempre && new RegExp(avatar.animaciones.siempre);
      const hueso = (p) => THREE.PropertyBinding.parseTrackName(p.name).nodeName;
      clip.tracks = clip.tracks.filter((p) => modelo.getObjectByName(hueso(p)) && !siempre?.test(hueso(p)));
      clips[nombre] = mezclador.clipAction(clip);
      clips[nombre].prestado = true;
    }
    return nombre;
  }
  async function clipDeBaile(nombre) {
    if (typeof nombre === 'object') return prestado(nombre);
    if (!clips[nombre] && nombre.startsWith('file:')) {
      const url = nombre;
      let animacion;
      if (/\.fbx$/i.test(nombre)) {
        const fbx = await new FBXLoader().loadAsync(url);
        // Mixamo puede incluir una pista vacía: se usa la más completa.
        const clip = fbx.animations.sort((a, b) => b.tracks.length - a.tracks.length)[0];
        if (clip && esqueleto) animacion = adaptar(fbx, clip, esqueleto, avatar.huesos);
        fbx.traverse((o) => { o.geometry?.dispose(); });
      } else {
        const { scene, animations } = await new GLTFLoader().loadAsync(url);
        scene.traverse((o) => { o.geometry?.dispose(); });
        animacion = animations[0];
      }
      if (animacion) clips[nombre] = mezclador.clipAction(animacion);
    }
    return clips[nombre] ? nombre : null;
  }

  async function bailar(motivo) {
    const lista = [...(avatar.animaciones.bailes || []), ...bailes.map((b) => b.url), ...(motivo === 'ausente' ? avatar.animaciones.descansos || [] : [])];
    if (!mezclador || !lista.length) return false;
    bailando = motivo;
    clearTimeout(finBaile);
    const nombre = await clipDeBaile(lista[Math.floor(Math.random() * lista.length)]).catch((e) => { console.error(`[baile] ${e.message}`); return null; });
    if (!nombre || bailando !== motivo) return Boolean(nombre);
    gesto = null;
    animar(nombre, true);
    finBaile = setTimeout(() => (motivo === 'ausente' ? bailar(motivo) : dejarDeBailar()), 20000);
    return true;
  }
  function dejarDeBailar() {
    if (!bailando) return;
    bailando = null;
    clearTimeout(finBaile);
    animar(avatar.animaciones.reposo, true);
  }

  let distancia = 0;
  const centroCamara = new THREE.Vector3();
  let alejar = 1;

  function desechar(raiz) {
    raiz.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [].concat(o.material || [])) {
        for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
        m.dispose();
      }
      o.skeleton?.dispose();
    });
  }
  function quitarModelo() {
    if (!modelo) return;
    mezclador.stopAllAction();
    mezclador.uncacheRoot(modelo);
    escena.remove(modelo);
    desechar(modelo);
    clearTimeout(finBaile);
    caras.length = 0;
    clips = {};
    texturas = [];
    actual = compania = esqueleto = gesto = bailando = conversado = null;
    for (const n of Object.keys(retratos)) delete retratos[n];
  }

  // Sin datos carga el primero; con ellos, cambia de personaje. El de antes sigue a la vista
  // hasta que el nuevo está listo; «antes» permite desvanecerlo.
  let turno = 0;
  async function cargarModelo(nuevo, susBailes, antes) {
    const mio = ++turno;
    const { scene, animations } = await new GLTFLoader().loadAsync((nuevo || avatar).modelo);
    if (mio !== turno) { desechar(scene); return false; }
    await antes?.();
    if (mio !== turno) { desechar(scene); return false; }
    quitarModelo();
    if (nuevo) { avatar = nuevo; bailes = susBailes || []; }
    modelo = scene;
    escena.add(scene);
    scene.traverse((o) => {
      if (!o.isMesh) return;
      if (o.isSkinnedMesh) esqueleto ||= o.skeleton;
      o.frustumCulled = false;
      // Los dibujos de la cara se funden con la piel en vez de recortarse: sin bordes de sierra.
      if (avatar.calcomanias?.includes(o.material.name)) {
        Object.assign(o.material, { transparent: true, alphaTest: 0.08, depthWrite: true });
        o.material.map.anisotropy = render.capabilities.getMaxAnisotropy();
        o.renderOrder = 1;
      } else if (o.material.transparent) o.renderOrder = 2;
      const velocidad = avatar.corre?.[o.material.name];
      if (velocidad && o.material.map) texturas.push({ textura: o.material.map, velocidad });
      const nombres = o.morphTargetDictionary;
      if (nombres && Object.keys(nombres).some((n) => /^gesture\d+$/.test(n))) {
        caras.push({ nombres, valores: o.morphTargetInfluences, indices: Object.keys(nombres).filter((n) => CARA.test(n)).map((n) => nombres[n]) });
      }
    });
    mezclador = new THREE.AnimationMixer(scene);
    for (const c of animations) clips[c.name] = mezclador.clipAction(c);
    const reposo = avatar.animaciones.reposo;
    mezclador.addEventListener('finished', () => animar(reposo, true));
    if (avatar.animaciones.siempre) {
      const siempre = new RegExp(avatar.animaciones.siempre);
      const base = animations.find((a) => a.name === reposo);
      compania = mezclador.clipAction(new THREE.AnimationClip('siempre', base.duration, base.tracks.filter((p) => siempre.test(p.name))));
    }
    animar(reposo, true);
    mezclador.update(0);
    scene.updateMatrixWorld(true);

    // Se mide el cuerpo, sin el humo ni nada transparente.
    const caja = new THREE.Box3();
    scene.traverse((o) => { if (o.isMesh && !o.material.transparent) caja.expandByObject(o, true); });
    const tam = caja.getSize(new THREE.Vector3());
    const centro = caja.getCenter(new THREE.Vector3());
    const margen = 1.12;
    const porAlto = tam.y * margen;
    const porAncho = (tam.x * margen) / camara.aspect;
    const lejos = Math.max(porAlto, porAncho) / 2 / Math.tan(THREE.MathUtils.degToRad(camara.fov / 2));
    centroCamara.copy(centro);
    distancia = caja.max.z - centro.z + lejos;
    medirCara(scene, caja);
    pendientes = ['normal', ...Object.keys(avatar.gestos || {})];
    document.body.dataset.listo = 'si';
    return true;
  }

  // ---------- Retratos ----------
  // Fotos de la cara del modelo con cada gesto. Se hacen en el mismo lienzo, entre dos
  // fotogramas, así que no se ven y sirven para cualquier avatar.
  const retratos = {};
  const camaraCara = new THREE.PerspectiveCamera(24, 1, 0.01, 50);
  let cara = null; // Centro y tamaño de la cabeza.
  function medirCara(scene, caja) {
    const hueso = scene.getObjectByName(avatar.huesos?.head || 'head');
    if (!hueso) return;
    const base = hueso.getWorldPosition(new THREE.Vector3());
    const alto = caja.max.y - base.y;
    // Se puede dejar más sitio a un lado para los accesorios de la cabeza.
    const { margen = 1.2, desplazamiento = 0 } = avatar.retrato || {};
    cara = { centro: new THREE.Vector3(base.x + alto * desplazamiento, base.y + alto * 0.43, base.z), alto: alto * margen, frente: caja.max.z };
  }
  function fotografiar(nombre) {
    const gestoAntes = [gesto, hastaGesto];
    gesto = avatar.gestos?.[nombre] || null;
    hastaGesto = Infinity;
    const momento = actual.time;
    actual.time = 0; // Siempre en la misma postura.
    conGesto(() => mezclador.update(0), 0, true);
    const lejos = cara.alto / 2 / Math.tan(THREE.MathUtils.degToRad(12));
    camaraCara.position.set(cara.centro.x, cara.centro.y, cara.frente + lejos);
    camaraCara.lookAt(cara.centro);
    const lado = Math.min(lienzo.width, lienzo.height);
    render.setViewport(0, 0, lado / render.getPixelRatio(), lado / render.getPixelRatio());
    render.render(escena, camaraCara);
    const foto = document.createElement('canvas');
    foto.width = foto.height = 256;
    const pincel = foto.getContext('2d');
    pincel.imageSmoothingQuality = 'high';
    pincel.drawImage(lienzo, 0, lienzo.height - lado, lado, lado, 0, 0, 256, 256);
    render.setViewport(0, 0, lienzo.clientWidth, lienzo.clientHeight);
    [gesto, hastaGesto] = gestoAntes;
    actual.time = momento;
    return foto.toDataURL('image/png');
  }
  let pendientes = [];
  // Una por fotograma, para no dar tirones.
  function siguienteRetrato() {
    // Solo en reposo: si no, saldría a medio saludo.
    if (!pendientes.length || !cara || actual !== clips[avatar.animaciones.reposo] || actual.getEffectiveWeight() < 1) return;
    const nombre = pendientes.shift();
    retratos[nombre] = fotografiar(nombre);
    conGesto(() => mezclador.update(0)); // Devuelve su cara y su postura: la foto no debe verse.
    alRetrato?.(nombre, retratos[nombre]);
  }

  // ---------- Ratón: solo se captura encima del avatar o del chat ----------
  let raton = null;
  let atrapado = false;
  let pulsado = null;

  function sobreAvatar(x, y) {
    const r = lienzo.getBoundingClientRect();
    if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) return false;
    const gl = render.getContext();
    const e = render.getPixelRatio();
    const pixel = new Uint8Array(4);
    gl.readPixels(Math.floor((x - r.left) * e), Math.floor((r.bottom - y) * e), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return pixel[3] > 20;
  }

  function revisarRaton() {
    if (!raton || pulsado) return;
    const enChat = document.elementFromPoint(raton.x, raton.y)?.closest('#chat');
    const encima = Boolean(enChat) || sobreAvatar(raton.x, raton.y);
    lienzo.style.cursor = encima ? 'grab' : 'default';
    if (encima !== atrapado) {
      atrapado = encima;
      window.asistente.raton(encima);
    }
  }

  window.addEventListener('mousemove', (e) => { raton = { x: e.clientX, y: e.clientY }; });
  lienzo.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !sobreAvatar(e.clientX, e.clientY)) return;
    lienzo.setPointerCapture(e.pointerId);
    pulsado = { x: e.screenX, y: e.screenY, movido: false };
    window.asistente.arrastrar();
  });
  lienzo.addEventListener('pointermove', (e) => {
    if (pulsado && Math.hypot(e.screenX - pulsado.x, e.screenY - pulsado.y) > 5) pulsado.movido = true;
  });
  function terminarArrastre(e) {
    if (!pulsado) return;
    const clic = e.type === 'pointerup' && !pulsado.movido;
    pulsado = null;
    window.asistente.soltar();
    if (clic) alClic();
  }
  lienzo.addEventListener('pointerup', terminarArrastre);
  lienzo.addEventListener('pointercancel', terminarArrastre);

  // ---------- Bucle ----------
  let antes = performance.now();
  function bucle(ahora) {
    requestAnimationFrame(bucle);
    const paso = ahora - antes;
    if (paso < 1000 / FPS - 2) return;
    antes = ahora;
    for (const x of texturas) x.textura.offset.y = ((ahora / 1000) * x.velocidad) % 1;
    if (mezclador) conGesto(() => mezclador.update(Math.min(paso / 1000, 0.1)), paso);
    // Un baile ocupa más sitio: la cámara se aleja un poco.
    alejar += ((bailando ? 1.25 : 1) - alejar) * 0.08;
    camara.position.set(centroCamara.x, centroCamara.y, centroCamara.z + distancia * alejar);
    camara.lookAt(centroCamara);
    siguienteRetrato();
    render.render(escena, camara);
    revisarRaton();
  }
  requestAnimationFrame(bucle);

  return {
    cargar: cargarModelo, ponerGesto, bailar, dejarDeBailar,
    // Con el gesto, si el modelo trae una animación propia para él (reír, saludar…).
    hablar: (como) => {
      if (bailando) return;
      const suya = avatar.animaciones.gestos?.[como];
      animar(clips[suya] ? suya : avatar.animaciones.hablar, false);
    },
    // La boca: «decir» y «empezar» siguen un texto; «sonar», un sonido.
    boca: { ...boca, sonar: (s) => boca.sonar(s, performance.now()) },
    bailando: () => bailando,
    retrato: (nombre) => retratos[nombre] || retratos.normal || '',
  };
}
