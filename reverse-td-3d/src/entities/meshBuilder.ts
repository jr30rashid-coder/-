import { BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const scratchPos = new Vector3();
const scratchEuler = new Euler();
const scratchQuat = new Quaternion();
const scratchScale = new Vector3();
const scratchMatrix = new Matrix4();

export interface PartTransform {
  position?: readonly [number, number, number] | undefined;
  rotation?: readonly [number, number, number] | undefined;
  scale?: readonly [number, number, number] | undefined;
}

/** تحويل نسخة هندسية إلى موضعه المحلي مع تحرير الأصل عند الدمج. */
export function bakeGeometry(source: BufferGeometry, transform: PartTransform = {}): BufferGeometry {
  const geom = source.index ? source.toNonIndexed() : source.clone();
  source.dispose();
  const pos = transform.position ?? [0, 0, 0];
  const rot = transform.rotation ?? [0, 0, 0];
  const scl = transform.scale ?? [1, 1, 1];
  scratchPos.set(pos[0], pos[1], pos[2]);
  scratchEuler.set(rot[0], rot[1], rot[2]);
  scratchQuat.setFromEuler(scratchEuler);
  scratchScale.set(scl[0], scl[1], scl[2]);
  scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
  geom.applyMatrix4(scratchMatrix);
  geom.computeVertexNormals();
  return geom;
}

/** دمج أجزاء الطرف أو الهيكل الواحد في BufferGeometry واحد وتصريف الأجزاء المؤقتة فورًا. */
export function fuseParts(parts: readonly BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries([...parts], false);
  for (const part of parts) {
    part.dispose();
  }
  merged.computeBoundingSphere();
  return merged;
}
