// Dos esqueletos con distinta altura, unidades y ejes: tras adaptar, deben adoptar la misma postura.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { adaptar } from '../ventana/adaptar.js';

const HUESOS = { // nombre estándar: [Mixamo, padre, posición en T (metros)]
  hips: ['Hips', null, [0, 1, 0]], spine: ['Spine', 'hips', [0, 1.1, 0]], chest: ['Spine1', 'spine', [0, 1.25, 0]], neck: ['Neck', 'chest', [0, 1.5, 0]], head: ['Head', 'neck', [0, 1.6, 0]],
  leftUpperArm: ['LeftArm', 'chest', [0.2, 1.45, 0]], leftLowerArm: ['LeftForeArm', 'leftUpperArm', [0.45, 1.45, 0]], leftHand: ['LeftHand', 'leftLowerArm', [0.7, 1.45, 0]],
  rightUpperArm: ['RightArm', 'chest', [-0.2, 1.45, 0]], rightLowerArm: ['RightForeArm', 'rightUpperArm', [-0.45, 1.45, 0]], rightHand: ['RightHand', 'rightLowerArm', [-0.7, 1.45, 0]],
  leftUpperLeg: ['LeftUpLeg', 'hips', [0.1, 0.95, 0]], leftLowerLeg: ['LeftLeg', 'leftUpperLeg', [0.1, 0.5, 0]], leftFoot: ['LeftFoot', 'leftLowerLeg', [0.1, 0.05, 0]],
};
function construir(nombre, escala, ejes) {
  const raiz = new THREE.Bone();
  raiz.name = 'root';
  const b = {};
  const mundo = {};
  for (const [k, [, padre, p]] of Object.entries(HUESOS)) {
    const hueso = b[k] = new THREE.Bone();
    hueso.name = nombre(k);
    mundo[k] = new THREE.Matrix4().compose(new THREE.Vector3(...p).multiplyScalar(escala), ejes(k), new THREE.Vector3(1, 1, 1));
    const local = (padre ? mundo[padre].clone().invert() : new THREE.Matrix4()).multiply(mundo[k]);
    local.decompose(hueso.position, hueso.quaternion, hueso.scale);
    (padre ? b[padre] : raiz).add(hueso);
  }
  raiz.updateMatrixWorld(true);
  return { raiz, b };
}
const azar = (k, s) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...[1, 2, 3].map((i) => Math.sin(k.length * i * s + k.charCodeAt(0)) * 2)));

test('adapta la postura aunque cambien proporciones, unidades y ejes', () => {
  const mix = construir((k) => `mixamorig${HUESOS[k][0]}`, 100, (k) => azar(k, 1.3));
  const avatar = construir((k) => k, 0.4, (k) => azar(k, 0.7));
  const esqueleto = new THREE.Skeleton([avatar.raiz, ...Object.values(avatar.b)]);

  // Animación: brazo izquierdo arriba, codo derecho doblado y una sentadilla de 20 cm.
  const girar = (k, ...euler) => {
    const h = mix.b[k];
    const padre = h.parent.getWorldQuaternion(new THREE.Quaternion());
    const w = h.getWorldQuaternion(new THREE.Quaternion());
    const fin = padre.invert().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler)).multiply(w));
    return new THREE.QuaternionKeyframeTrack(`${h.name}.quaternion`, [0, 1], [...h.quaternion.toArray(), ...fin.toArray()]);
  };
  const c = mix.b.hips.position;
  const clip = new THREE.AnimationClip('prueba', 1, [girar('leftUpperArm', 0, 0, 1.2), girar('rightLowerArm', 0, 1.1, 0), girar('leftUpperLeg', -0.9, 0, 0),
    new THREE.VectorKeyframeTrack(`${mix.b.hips.name}.position`, [0, 1], [c.x, c.y, c.z, c.x, c.y - 20, c.z])]);

  const nuevo = adaptar(mix.raiz, clip, esqueleto);
  const poner = (raiz, animacion) => { const m = new THREE.AnimationMixer(raiz); m.clipAction(animacion).play(); m.setTime(0.97); raiz.updateMatrixWorld(true); };
  poner(mix.raiz, clip);
  poner(avatar.raiz, nuevo);
  const direccion = (e, de, a) => e.b[a].getWorldPosition(new THREE.Vector3()).sub(e.b[de].getWorldPosition(new THREE.Vector3())).normalize();
  for (const [de, a] of [['leftUpperArm', 'leftLowerArm'], ['leftLowerArm', 'leftHand'], ['rightLowerArm', 'rightHand'], ['leftUpperLeg', 'leftLowerLeg'], ['neck', 'head']]) {
    assert.ok(direccion(mix, de, a).distanceTo(direccion(avatar, de, a)) < 0.02, `${de} → ${a}`);
  }
  // 20 cm de 100 en el original son 8 cm de 40 en el avatar.
  assert.ok(Math.abs((0.4 - avatar.b.hips.getWorldPosition(new THREE.Vector3()).y) - 0.08 * 0.97) < 0.004);
});

test('rechaza lo que no es de Mixamo', () => {
  const avatar = construir((k) => k, 1, () => new THREE.Quaternion());
  assert.throws(() => adaptar(new THREE.Group(), new THREE.AnimationClip('x', 1, []), new THREE.Skeleton(Object.values(avatar.b))), /Mixamo/);
});
