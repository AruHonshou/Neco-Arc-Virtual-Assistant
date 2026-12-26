# Guía de Neco Arc Asistente Virtual

<img src="ventana/retratos/neco.png" width="96" alt="Neco Arc"> <img src="ventana/retratos/chaos.png" width="96" alt="Chaos">

Un asistente de escritorio para **Windows de 64 bits**. Elige a Neco Arc o Chaos y pídele ayuda por voz o por escrito, en español o inglés. Claude interpreta tus peticiones tanto en el chat como en el modo agente.

## Primeros pasos

1. En [las descargas del proyecto](https://github.com/AruHonshou/Neco-Arc-Virtual-Assistant/releases/latest), descarga el archivo de la versión que termine en `.exe`. Si solo tienes el código, consulta [Cómo ejecutar el proyecto](#cómo-ejecutar-el-proyecto).
2. Ejecuta el instalador y abre **Neco Arc Asistente Virtual** desde el escritorio o el menú Inicio.
3. Abre **Ajustes → Cuenta de Claude**. Si hace falta, instala Claude Code desde ahí e inicia sesión con una cuenta que tenga acceso. Las peticiones requieren conexión a internet y consumen el uso disponible de tu plan de Claude.
4. Elige el personaje, el idioma de la interfaz y el modelo de Claude. Pulsa **Empezar**. Ya puedes escribir en el chat.

## Hablar con Neco

La voz es opcional. En **Ajustes → Entender tu voz**, pulsa **Descargar** y espera a que termine. La descarga ocupa unos 672 MB y se hace una sola vez. Si ya está instalada, puedes usar el micrófono directamente.

- **Una petición**. Pulsa el botón del micrófono o `Ctrl + Alt + M`. Puedes hablar sin decir el nombre.
- **Manos libres**. Activa el interruptor y di «Neco, abre Steam» o «Neco, pon un recordatorio para dentro de diez minutos». También puedes decir «Neco», esperar a que te escuche y continuar después de una pausa.
- **Con Chaos**. Usa «Chaos» en lugar de «Neco». Por ejemplo, «Chaos, open Spotify».

Si Windows bloquea el micrófono, revisa en Configuración que las aplicaciones de escritorio tengan acceso al micrófono.

| Para… | Di o pulsa |
|---|---|
| Mostrar el chat | `Ctrl + Alt + N` |
| Detener una tarea | Botón **Parar** o el atajo que aparece al pasar el ratón por encima |
| Ocultar el personaje sin cerrar la aplicación | «Neco, desaparece» |
| Cerrar la aplicación por completo | «Neco, ciérrate» o **Salir** en el icono junto al reloj de Windows |

## Privacidad y permisos

Con **Manos libres** activo, el micrófono queda abierto. El reconocimiento de voz se hace en el equipo. Cuando le hablas al asistente, Claude recibe la petición convertida en texto y el contexto necesario para responder, como los nombres de los programas instalados y abiertos. Según la tarea también puede acceder a archivos, imágenes o capturas de la pantalla.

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

Para generar el instalador en `instalador/` sin publicar nada en internet, ejecuta este comando.

```powershell
npx electron-builder --win nsis --x64 --publish never
```

## Créditos

Proyecto personal de AruHonshou, sin afiliación oficial con TYPE-MOON. Consulta los [créditos y condiciones de los recursos](CREDITOS.md) antes de reutilizar los personajes, modelos, sonidos u otros materiales.
