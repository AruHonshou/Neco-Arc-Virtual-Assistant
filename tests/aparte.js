// Las pruebas abren la app de verdad. Con esto lo hacen fuera de la pantalla y sin quitar el
// foco, para poder seguir usando el PC. Se carga antes que main.js.
'use strict';
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
const poner = BrowserWindow.prototype.setBounds;
BrowserWindow.prototype.setBounds = function (b) { poner.call(this, { ...b, x: -5000, y: 60 }); };
BrowserWindow.prototype.show = function () { this.setBounds(this.getBounds()); BrowserWindow.prototype.showInactive.call(this); };
BrowserWindow.prototype.focus = function () {};
app.on('browser-window-created', (_e, v) => v.webContents.setBackgroundThrottling(false));
