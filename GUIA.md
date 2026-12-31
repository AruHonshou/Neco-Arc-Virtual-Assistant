# Guía de Neco Arc Asistente Virtual

<img src="ventana/retratos/neco.png" width="88" alt="Neco Arc"> <img src="ventana/retratos/chaos.png" width="88" alt="Chaos"> <img src="ventana/retratos/bubbles.png" width="88" alt="Bubbles"> <img src="ventana/retratos/destiny.png" width="88" alt="Destiny"> <img src="ventana/retratos/evolution.png" width="88" alt="Evolution">

Un asistente de escritorio para **Windows de 64 bits**. Elige uno de los cinco personajes y pídele ayuda por voz o por escrito, en español o inglés.

## Primeros pasos

1. En [las descargas del proyecto](https://github.com/AruHonshou/Neco-Arc-Virtual-Assistant/releases/latest), descarga el archivo de la versión que termine en `.exe`. Si solo tienes el código, consulta [Cómo ejecutar el proyecto](#cómo-ejecutar-el-proyecto).
2. Ejecuta el instalador y abre **Neco Arc Asistente Virtual** desde el escritorio o el menú Inicio.
3. En **Ajustes → Cómo quieres usarme**, elige **Sin IA** para aplicaciones y Spotify o **Con Claude** para el chat y el modo agente. Puedes cambiarlo después.
4. Solo si eliges **Con Claude**, ve a **Cuenta de Claude** e inicia sesión. Desde ahí puedes instalar Claude Code si te falta. Las peticiones requieren conexión y consumen el uso disponible de tu plan.
5. Elige personaje e idioma. Pulsa **Empezar**. Ya puedes escribir en el chat.

## Sin IA

Funciona sin cuenta de Claude. Para hablar en manos libres, empieza con «Neco» o el nombre de tu personaje. Al escribir o pulsar el micrófono, puedes omitirlo.

| Lo que quieres hacer | Ejemplos |
|---|---|
| Abrir o cerrar programas y juegos | «Abre Steam y Discord», «Cierra la calculadora», «Open Blender» |
| Buscar sin reproducir | «Busca música para estudiar en Spotify» |
| Reproducir | «Abre Spotify y pon música», «Pon [título] de [artista]», «Pon el álbum [nombre]», «Pon la playlist [nombre]» |
| Controlar la música | «Pausa Spotify», «Reanuda», «Siguiente canción», «Pon la anterior», «¿Qué está sonando?» |
| Cambiar el orden | «Activa el modo aleatorio», «Repite esta canción», «Quita la repetición» |
| Ajustar solo Spotify | «Baja el volumen un poco», «Pon el volumen al 40 %», «Silencia Spotify», «Activa el sonido de Spotify» |

Neco busca en los programas de Windows, los accesos del escritorio y los juegos de Steam y Epic. Si instalaste algo nuevo, pídeselo directamente. Si no lo encuentra, escribe un nombre corto en **Ajustes → Mis aplicaciones** y pulsa **Elegir archivo** para señalar el programa `.exe`. **Quitar** borra ese nombre de la lista y conserva el programa.

Neco pregunta antes de cerrar varias ventanas del mismo programa. Puedes decir «sí» o «no». El cierre respeta los avisos para guardar cambios. Algunas aplicaciones quedan junto al reloj de Windows y otras requieren permisos que Neco no tiene.

Usa Spotify para Windows con la sesión iniciada en ese equipo. Los resultados disponibles dependen de Spotify, tu cuenta y la conexión. Para ajustar el volumen, primero reproduce algo en el PC. Si hay varias canciones con el mismo título, añade el artista. El chat también tiene botones para ir a la pista anterior, pausar, seguir y pasar a la siguiente.

## Cambiar de personaje

En **Ajustes → Personaje** puedes cambiar de modelo sin perder el chat. La próxima vez que abras la aplicación, aparecerá el último que elegiste.

**Bubbles, Destiny y Evolution** funcionan sin sonido, incluidos los avisos. Puedes hablarles por el micrófono y leer sus respuestas. Al volver a **Neco Arc** o **Chaos**, se recupera tu preferencia de sonido.

## Hablar con el asistente

La voz es opcional. En **Ajustes → Entender tu voz**, pulsa **Descargar** y espera a que termine. La descarga ocupa unos 672 MB y se hace una sola vez. Si ya está instalada, puedes usar el micrófono directamente.

- **Una petición**. Pulsa el botón del micrófono o `Ctrl + Alt + M`. Puedes hablar sin decir el nombre.
- **Manos libres**. Activa el interruptor y di «Neco, abre Steam» o «Neco, pausa Spotify». También puedes decir «Neco», esperar a que te escuche y continuar después de una pausa.
- **Con otro personaje**. Di el nombre del que elegiste. Por ejemplo, «Chaos, open Spotify», «Bubbles, abre Blender», «Destiny, ciérrate» o «Evolution, abre Steam».

Si Windows bloquea el micrófono, revisa en Configuración que las aplicaciones de escritorio tengan acceso al micrófono.

| Para… | Di o pulsa |
|---|---|
| Mostrar el chat | `Ctrl + Alt + N` |
| Ocultar solo el chat | **−** en la esquina superior derecha |
| Detener una tarea | Botón **Parar** o el atajo que aparece al pasar el ratón por encima |
| Ocultar el personaje sin cerrar la aplicación | «Neco, desaparece» |
| Cerrar la aplicación por completo | **×** en la esquina superior derecha, «Neco, ciérrate» o **Salir** en el icono junto al reloj de Windows |

## Privacidad y permisos

Con **Manos libres** activo, el micrófono queda abierto. El reconocimiento de voz se hace en el equipo. En **Sin IA**, Neco interpreta las órdenes en tu PC. Las búsquedas de música se realizan en la propia aplicación de Spotify.

En **Con Claude**, Claude recibe la petición convertida en texto y el contexto necesario para responder, como los nombres de los programas instalados y abiertos. Según la tarea también puede acceder a archivos, imágenes o capturas de la pantalla.

Para empezar, deja **Permiso total** desactivado. Revisa las solicitudes de permiso antes de aceptar cambios en tu equipo.

La versión instalada guarda los ajustes, el registro de acciones y las conversaciones del agente en `%APPDATA%\Neco Arc Asistente Virtual`. Al ejecutar el código se usa la carpeta `datos/`. El registro puede contener tus palabras, rutas de archivos y detalles de las acciones. Si informas de un error, comparte solo un ejemplo sin datos personales.

## Cómo ejecutar el proyecto

Se ha probado en Windows x64 con Node.js 24 y npm. En la carpeta del proyecto, ejecuta en orden estos comandos.

```powershell
npm ci
npm test
npm start
```

`npm test` ejecuta las comprobaciones automáticas con respuestas simuladas de Claude. Las pruebas manuales de la carpeta `tests/` se ejecutan por separado. Algunas usan una sesión real de Claude o controlan programas de Windows.

Para comprobar el chat y los botones de **Sin IA** en la ventana de Neco, ejecuta `npx electron tests/sin-ia.prueba.js`. Esta prueba simula las respuestas de Windows y deja intacta tu reproducción de Spotify.

Para generar el instalador en `instalador/` sin publicar nada en internet, ejecuta este comando.

```powershell
npx electron-builder --win nsis --x64 --publish never
```

## Créditos

Proyecto personal de AruHonshou, sin afiliación oficial con TYPE-MOON. Consulta los [créditos y condiciones de los recursos](CREDITOS.md) antes de reutilizar los personajes, modelos, sonidos u otros materiales.
