// Todo lo que dice el asistente, en español e inglés. {x} se sustituye al usarlo.
'use strict';

const T = {
  salir: ['Hasta luego.', 'See you later.'],
  ocultar: ['Me oculto. Puedes volver con Ctrl+Alt+N.', 'Hiding now. Press Ctrl+Alt+N to bring me back.'],
  controlNo: ['No he podido hacerlo. Sigo aquí.', 'I couldn’t do that. I’m still here.'],
  abriendo: ['Abriendo {x}.', 'Opening {x}.'],
  abriendoEn: ['Abriendo {x} en {nav}.', 'Opening {x} in {nav}.'],
  abriendoCarpeta: ['Abriendo la carpeta {x}.', 'Opening the {x} folder.'],
  abriendoAjustes: ['Abriendo la configuración de Windows.', 'Opening Windows settings.'],
  noEncuentro: ['No encuentro «{x}» entre tus programas.', 'I can\'t find “{x}” among your programs.'],
  quisoDecir: ['No encuentro «{x}». ¿Quieres abrir {y}?', 'I can\'t find “{x}”. Open {y} instead?'],
  pregunteAbrir: ['Pregunté si quería abrir {y}.', 'I asked whether to open {y}.'],
  sinVentana: ['No veo ninguna ventana abierta de «{x}».', 'I don\'t see an open window for “{x}”.'],
  cerrarUna: ['¿Cierro esta ventana?', 'Close this window?'],
  cerrarVarias: ['¿Cierro estas {n} ventanas?', 'Close these {n} windows?'],
  yMas: ['• y {n} más', '• and {n} more'],
  sigueAbierta: ['He pedido que se cierre, pero sigue abierta. Quizá te pregunta si quieres guardar.', 'I asked it to close, but it\'s still open. It may be asking whether to save.'],
  cerrado: ['{x} cerrado.', '{x} closed.'],
  cerradas: ['He cerrado {n} ventanas.', 'I closed {n} windows.'],
  pregunteCerrar: ['Pregunté si cerraba {x}.', 'I asked whether to close {x}.'],
  volumen: ['Volumen al {v} %.', 'Volume at {v}%.'],
  silenciado: ['Sonido silenciado (volumen al {v} %).', 'Sound muted (volume at {v}%).'],
  pausar: ['En pausa.', 'Paused.'],
  reproducir: ['Reproduciendo.', 'Playing.'],
  siguiente: ['Siguiente.', 'Next track.'],
  anterior: ['Anterior.', 'Previous track.'],
  sinReproductor: ['No hay ningún reproductor activo. Prueba «pon» y lo que quieras escuchar.', 'Nothing is playing. Try “play” and whatever you want to hear.'],
  medioNo: ['El reproductor no aceptó la orden.', 'The player didn\'t accept that.'],
  suena: ['Suena «{x}» de {y}.', 'Playing “{x}” by {y}.'],
  suenaSolo: ['Suena «{x}».', 'Playing “{x}”.'],
  sigueSonando: ['Sigue sonando «{x}». No he podido cambiar a «{y}».', '“{x}” is still playing. I couldn\'t switch to “{y}”.'],
  spotifyNo: ['No he conseguido poner «{x}» en Spotify.', 'I couldn\'t play “{x}” on Spotify.'],
  sinSpotify: ['No tienes Spotify instalado, así que te busco «{x}» en YouTube.', 'Spotify isn\'t installed, so I\'m searching YouTube for “{x}”.'],
  buscando: ['Buscando «{x}» en {y}.', 'Searching {y} for “{x}”.'],
  dejado: ['Vale, lo dejo como está.', 'Okay, I\'ll leave it.'],
  personaje: ['Soy {x}. ¿Qué hacemos?', 'I\'m {x}. What are we doing?'],
  personajeYa: ['Ya estás con {x}.', 'You\'re already with {x}.'],
  personajeOcupado: ['Déjame terminar esto y cambiamos.', 'Let me finish this first, then we\'ll switch.'],
  modelo: ['Ahora pienso con {x}.', 'Now thinking with {x}.'],
  modeloNo: ['Ahora no puedo cambiar de modelo.', 'I can\'t switch models right now.'],
  idioma: ['Ahora hablo en español.', 'I\'ll speak English now.'],
  error: ['No he podido hacerlo: {x}', 'I couldn\'t do it: {x}'],
  noEntiendo: ['No te entendí bien: «{x}». ¿Me lo dices de otra forma?', 'I didn\'t quite get that: “{x}”. Could you say it another way?'],
  noEntiendoIA: ['No he entendido qué quieres que haga. ¿Me lo dices de otra forma?', 'I didn\'t get that. Could you say it another way?'],
  aLas: [' a las {x}', ' at {x}'],
  recordare: ['Te aviso {cuando}: {x}', 'I\'ll remind you {cuando}: {x}'],
  tiempoCumplido: ['¡Tiempo!', 'Time\'s up!'],
  sinAvisos: ['No tienes recordatorios.', 'You have no reminders.'],
  avisos: ['Tus recordatorios:', 'Your reminders:'],
  nota: ['Anotado.', 'Noted.'],
  notas: ['Tus notas:', 'Your notes:'],
  sinNotas: ['No tienes notas.', 'You have no notes.'],
  claudeMd: ['# Instrucciones para esta carpeta\n\nEscribe aquí lo que deba tener siempre en cuenta al trabajar en esta carpeta.\n', '# Instructions for this folder\n\nWrite here what should always be kept in mind when working in this folder.\n'],
  tu: ['Tú', 'You'],
  planListo: ['Tengo un plan para que lo mires.', 'I have a plan for you to look at.'],
  nueva: ['Empezamos de cero. ¿Qué hacemos?', 'Fresh start. What are we doing?'],
  rutina: ['Aprendido. Cuando digas «{x}», haré esto: {y}', 'Learned. When you say “{x}”, I\'ll do this: {y}'],
  rutinas: ['Esto me has enseñado:', 'Here\'s what you\'ve taught me:'],
  sinRutinas: ['Aún no me has enseñado nada. Prueba: «cuando diga modo juego, abre Steam y Discord».', 'You haven\'t taught me anything yet. Try: “when I say game mode, open Steam and Discord”.'],
  olvidada: ['Olvidado: «{x}».', 'Forgotten: “{x}”.'],
  olvidadaNo: ['No conozco ninguna rutina «{x}».', 'I don\'t know a routine called “{x}”.'],
};

function crearTextos(idioma) {
  return (clave, datos = {}) => {
    let texto = T[clave][idioma() === 'en' ? 1 : 0];
    if (Array.isArray(texto)) texto = texto[Math.floor(Math.random() * texto.length)];
    return texto.replace(/\{(\w+)\}/g, (_, k) => datos[k] ?? '');
  };
}

module.exports = { crearTextos };
