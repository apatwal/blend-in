import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V3 = [number, number, number];
export interface Place {
  at?: V3;
  rot?: V3;
  scale?: V3 | number;
}

const tmp = new THREE.Object3D();

/** Collects simple coloured shapes and welds them into one mesh, so a whole town is one draw call. */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];
  private base = new THREE.Matrix4();

  /** Everything added until the next call is placed relative to this spot. */
  origin(x = 0, y = 0, z = 0, turn = 0): this {
    tmp.position.set(x, y, z);
    tmp.rotation.set(0, turn, 0);
    tmp.scale.setScalar(1);
    tmp.updateMatrix();
    this.base.copy(tmp.matrix);
    return this;
  }

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, { at = [0, 0, 0], rot = [0, 0, 0], scale = 1 }: Place = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
    tmp.position.set(...at);
    tmp.rotation.set(...rot);
    if (typeof scale === 'number') tmp.scale.setScalar(scale);
    else tmp.scale.set(...scale);
    tmp.updateMatrix();
    g.applyMatrix4(tmp.matrix).applyMatrix4(this.base);
    g.computeVertexNormals();
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }

  box = (w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rot?: V3) =>
    this.add(new THREE.BoxGeometry(w, h, d), color, { at: [x, y + h / 2, z], rot });
  cyl = (r0: number, r1: number, h: number, sides: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rot?: V3) =>
    this.add(new THREE.CylinderGeometry(r1, r0, h, sides), color, { at: [x, y + h / 2, z], rot });
  ball = (r: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, scale: V3 | number = 1, detail = 1) =>
    this.add(new THREE.IcosahedronGeometry(r, detail), color, { at: [x, y, z], scale });
  /** A rod from one point to another, for limbs and the like. */
  rod(a: V3, b: V3, r0: number, r1: number, sides: number, color: THREE.ColorRepresentation): this {
    const from = new THREE.Vector3(...a);
    const way = new THREE.Vector3(...b).sub(from);
    const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize()));
    const mid = from.addScaledVector(way, 0.5);
    return this.add(new THREE.CylinderGeometry(r1, r0, way.length(), sides), color, { at: [mid.x, mid.y, mid.z], rot: [turn.x, turn.y, turn.z] });
  }
  /** A flat disc lying on the ground. */
  disc = (r: number, sides: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) =>
    this.add(new THREE.CircleGeometry(r, sides), color, { at: [x, y, z], rot: [-Math.PI / 2, 0, 0] });

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return g;
  }
}
