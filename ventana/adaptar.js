// Pasa una animación de Mixamo a cualquier avatar con esqueleto humano: copia cuánto gira
// cada hueso respecto a su pose en T, así que no importan las proporciones ni los ejes.
import * as THREE from 'three';

// Mixamo → nombre estándar. avatar.json puede cambiar los nombres del avatar con «huesos».
const MAPA = {
  Hips: 'hips', Spine: 'spine', Spine1: 'chest', Spine2: 'upperChest', Neck: 'neck', Head: 'head',
  LeftShoulder: 'leftShoulder', LeftArm: 'leftUpperArm', LeftForeArm: 'leftLowerArm', LeftHand: 'leftHand',
  RightShoulder: 'rightShoulder', RightArm: 'rightUpperArm', RightForeArm: 'rightLowerArm', RightHand: 'rightHand',
  LeftUpLeg: 'leftUpperLeg', LeftLeg: 'leftLowerLeg', LeftFoot: 'leftFoot', LeftToeBase: 'leftToes',
  RightUpLeg: 'rightUpperLeg', RightLeg: 'rightLowerLeg', RightFoot: 'rightFoot', RightToeBase: 'rightToes',
};
const FPS = 30;
const sinPrefijo = (n) => n.replace(/^mixamorig\d*[:_]?/i, '');

export function adaptar(origen, clip, esqueleto, huesos = {}) {
  // Pose en T del avatar, tal como se unió la malla al esqueleto.
  const reposo = new Map(esqueleto.bones.map((b, i) => {
    const m = esqueleto.boneInverses[i].clone().invert();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    m.decompose(p, q, new THREE.Vector3());
    return [b, { p, q }];
  }));
  const porNombre = Object.fromEntries(esqueleto.bones.map((b) => [b.name, b]));

  origen.updateMatrixWorld(true);
  const pares = new Map(); // hueso del avatar → { fuente, q0inv }
  origen.traverse((o) => {
    const estandar = MAPA[sinPrefijo(o.name)];
    const destino = estandar && porNombre[huesos[estandar] || estandar];
    if (destino && !pares.has(destino)) pares.set(destino, { fuente: o, q0inv: o.getWorldQuaternion(new THREE.Quaternion()).invert() });
  });
  const cadera = porNombre[huesos.hips || 'hips'];
  if (!pares.has(cadera) || pares.size < 10) throw new Error('No parece una animación de Mixamo para un esqueleto humano.');

  const fuenteCadera = pares.get(cadera).fuente;
  const cadera0 = fuenteCadera.getWorldPosition(new THREE.Vector3());
  const pie = [...pares].filter(([b]) => /foot|toes/i.test(b.name)).map(([b, { fuente }]) => [reposo.get(b).p.y, fuente.getWorldPosition(new THREE.Vector3()).y]);
  const suelo = pie.length ? pie.reduce((a, b) => (b[1] < a[1] ? b : a)) : [0, 0];
  const escala = (reposo.get(cadera).p.y - suelo[0]) / (cadera0.y - suelo[1]);

  const mezclador = new THREE.AnimationMixer(origen);
  mezclador.clipAction(clip).play();
  const pasos = Math.max(2, Math.ceil(clip.duration * FPS) + 1);
  const tiempos = Float32Array.from({ length: pasos }, (_, i) => Math.min(clip.duration - 1e-4, i / FPS));
  const giros = new Map([...pares.keys()].map((b) => [b, new Float32Array(pasos * 4)]));
  const lugares = [];

  for (let i = 0; i < pasos; i++) {
    mezclador.setTime(tiempos[i]);
    origen.updateMatrixWorld(true);
    const mundo = new Map();
    // Giro global de cada hueso del avatar; los que Mixamo no tiene siguen a su padre.
    const global = (b) => {
      if (mundo.has(b)) return mundo.get(b);
      const q = new THREE.Quaternion();
      const par = pares.get(b);
      if (par) par.fuente.getWorldQuaternion(q).multiply(par.q0inv).multiply(reposo.get(b).q);
      else if (reposo.has(b.parent)) q.copy(global(b.parent)).multiply(reposo.get(b.parent).q.clone().invert()).multiply(reposo.get(b).q);
      else q.copy(reposo.get(b).q);
      mundo.set(b, q);
      return q;
    };
    for (const [b, valores] of giros) {
      const padre = reposo.has(b.parent) ? global(b.parent) : new THREE.Quaternion();
      const local = padre.clone().invert().multiply(global(b)).normalize();
      // El mismo giro tiene dos escrituras: se elige la cercana a la anterior para que no salte.
      if (i && local.x * valores[i * 4 - 4] + local.y * valores[i * 4 - 3] + local.z * valores[i * 4 - 2] + local.w * valores[i * 4 - 1] < 0) local.set(-local.x, -local.y, -local.z, -local.w);
      local.toArray(valores, i * 4);
    }
    lugares.push(fuenteCadera.getWorldPosition(new THREE.Vector3()).sub(cadera0).multiplyScalar(escala));
  }
  mezclador.stopAllAction();
  mezclador.uncacheRoot(origen);

  // Se queda en su sitio: se quita el desplazamiento medio por el suelo, no el sube y baja.
  const media = lugares.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pasos).setY(0);
  const base = reposo.get(cadera).p;
  const padre = cadera.parent;
  const aLocal = new THREE.Matrix4();
  if (reposo.has(padre)) aLocal.compose(reposo.get(padre).p, reposo.get(padre).q, new THREE.Vector3(1, 1, 1)).invert();
  const posiciones = new Float32Array(pasos * 3);
  lugares.forEach((p, i) => p.sub(media).add(base).applyMatrix4(aLocal).toArray(posiciones, i * 3));

  return new THREE.AnimationClip(clip.name, clip.duration, [
    new THREE.VectorKeyframeTrack(`${cadera.name}.position`, tiempos, posiciones),
    ...[...giros].map(([b, v]) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, tiempos, v)),
  ]);
}
