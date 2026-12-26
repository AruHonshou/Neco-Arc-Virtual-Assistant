// Agrupa el audio del micrófono en trozos de 0,1 s (a 16 kHz).
class Microfono extends AudioWorkletProcessor {
  constructor() {
    super();
    this.trozo = new Float32Array(1600);
    this.lleno = 0;
  }

  process([entrada]) {
    const canal = entrada[0];
    if (!canal) return true;
    for (const muestra of canal) {
      this.trozo[this.lleno++] = muestra;
      if (this.lleno === this.trozo.length) {
        this.port.postMessage(this.trozo.slice());
        this.lleno = 0;
      }
    }
    return true;
  }
}
registerProcessor('microfono', Microfono);
