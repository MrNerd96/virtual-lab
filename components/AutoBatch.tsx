import { useEffect } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Draws a large model with far fewer draw calls. Our apparatus is built from hundreds of small meshes, each with its
// own material, and on a laptop the cost of telling the GPU to draw each one, not the pixels, is what makes turning
// and zooming the view uneven. This merges meshes that have stayed still and unchanged for a moment into one mesh
// per look (material type, colour, roughness...), and draws those instead of the originals.
//
// Nothing about how a model is written changes:
// - A mesh that moves, appears or disappears, or changes colour (as a highlighted part does) leaves its merged mesh
//   at once and is drawn on its own; once it has been still again for a moment it is merged again. A mesh that keeps
//   moving now and then is left on its own for good.
// - The originals stay in the scene, moved to a layer the camera does not draw but the raycasters still see, so
//   picking parts works as before. The merged meshes cannot be picked.
// - See-through meshes and anything unusual (instanced, skinned, custom shaders, mirrored) are never merged.
// Put it inside a Canvas, after the model.

export const HIDDEN = 31;              // the layer the merged originals are moved to (raycasters should enable it)
const STILL = 30;                      // frames a mesh must be unchanged before it is merged
const SETTLE = 90;                     // frames after a mesh first appears in which its moves are not counted
const RESTLESS = 3;                    // moves after settling that mark a mesh as one to leave alone
const BUDGET_MS = 4;                   // time per frame to spend merging
const MERGEABLE = new Set(['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshBasicMaterial', 'MeshLambertMaterial', 'MeshPhongMaterial']);

type AnyMat = THREE.Material & {
    color?: THREE.Color; emissive?: THREE.Color; emissiveIntensity?: number; roughness?: number; metalness?: number;
    map?: THREE.Texture | null; normalMap?: THREE.Texture | null; roughnessMap?: THREE.Texture | null; metalnessMap?: THREE.Texture | null;
    envMapIntensity?: number; flatShading?: boolean; wireframe?: boolean; clearcoat?: number; sheen?: number; transmission?: number; ior?: number;
    specular?: THREE.Color; shininess?: number; fog?: boolean;
};
type Rec = {
    mesh: THREE.Mesh; ok: boolean; m: Float64Array; vis: boolean; geo: THREE.BufferGeometry; pv: number; iv: number;
    mat: AnyMat; mv: number; col: number[]; op: number;
    age: number; still: number; moves: number; restless: boolean; seen: number; mask: number;
    batch: Batch | null; range: [number, number]; key: string | null;
};
type Batch = { key: string; mesh: THREE.Mesh; members: Rec[]; out: number };

const hex = (c?: THREE.Color) => (c ? c.getHex() : -1);
// The raw colour and glow of a material, compared every frame (getHex converts colour spaces, too slow for that)
const colours = (m: AnyMat, into: number[] = []) => {
    const c = m.color, e = m.emissive;
    into[0] = c ? c.r : -1; into[1] = c ? c.g : -1; into[2] = c ? c.b : -1;
    into[3] = e ? e.r : -1; into[4] = e ? e.g : -1; into[5] = e ? e.b : -1; into[6] = m.emissiveIntensity ?? -1;
    return into;
};
const sameColours = (m: AnyMat, s: number[]) => {
    const c = m.color, e = m.emissive;
    return (c ? c.r === s[0] && c.g === s[1] && c.b === s[2] : s[0] === -1) && (e ? e.r === s[3] && e.g === s[4] && e.b === s[5] : s[3] === -1) && (m.emissiveIntensity ?? -1) === s[6];
};
// How many times an attribute has been changed (an interleaved one keeps the count on its buffer)
const ver = (a?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) =>
    !a ? 0 : (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data.version : (a as THREE.BufferAttribute).version;
const usesUv = (m: AnyMat) => !!(m.map || m.normalMap || m.roughnessMap || m.metalnessMap);

// Whether a mesh can ever be merged (checked once)
const mergeable = (mesh: THREE.Mesh) => {
    const g = mesh.geometry, m = mesh.material as AnyMat;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh || mesh.morphTargetInfluences) return false;
    if (Array.isArray(m) || !MERGEABLE.has(m.type) || m.transparent || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
    if ((g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || g.drawRange.count !== Infinity || g.drawRange.start !== 0) return false;
    if (mesh.renderOrder !== 0 || mesh.layers.mask !== 1 || mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
    const pos = g.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos || (pos as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || !(pos.array instanceof Float32Array)) return false;
    return true;
};

// What makes meshes look alike: those with the same key can share one merged mesh and one material
const lookKey = (m: AnyMat) => [
    m.type, hex(m.color), hex(m.emissive), m.emissiveIntensity, m.roughness, m.metalness, m.opacity, m.side,
    m.map?.uuid, m.normalMap?.uuid, m.roughnessMap?.uuid, m.metalnessMap?.uuid, m.envMapIntensity, m.flatShading,
    m.wireframe, m.clearcoat, m.sheen, m.transmission, m.ior, hex(m.specular), m.shininess, m.vertexColors,
    m.toneMapped, m.depthTest, m.depthWrite, m.polygonOffset, m.alphaTest, m.fog, m.version,
].join('|');

export const AutoBatch = () => {
    const scene = useThree(s => s.scene);
    const raycaster = useThree(s => s.raycaster);

    useEffect(() => {
        raycaster.layers.enable(HIDDEN);
        const root = new THREE.Group();
        root.name = 'AutoBatch';
        root.matrixAutoUpdate = false;
        scene.add(root);
        const recs = new Map<THREE.Mesh, Rec>();
        const batches = new Set<Batch>();
        let frame = 0;

        const hide = (r: Rec) => { r.mask = r.mesh.layers.mask; r.mesh.layers.set(HIDDEN); };
        const show = (r: Rec) => { r.mesh.layers.mask = r.mask; };

        const dissolve = (b: Batch) => {
            for (const r of b.members) if (r.batch === b) { show(r); r.batch = null; }
            root.remove(b.mesh);
            b.mesh.geometry.dispose();
            (b.mesh.material as THREE.Material).dispose();
            batches.delete(b);
        };

        // Takes one mesh out of its merged mesh: its triangles there are collapsed to nothing, and it is drawn again
        const leave = (r: Rec) => {
            const b = r.batch!;
            r.batch = null;
            show(r);
            b.out++;
            if (b.members.length - b.out < 2) { dissolve(b); return; }
            const g = b.mesh.geometry, [start, count] = r.range;
            if (g.index) {
                const a = g.index.array as Uint32Array | Uint16Array, v = a[start];
                a.fill(v, start, start + count);
                g.index.addUpdateRange(start, count);
                g.index.needsUpdate = true;
            } else {
                const p = g.attributes.position as THREE.BufferAttribute, a = p.array as Float32Array;
                for (let i = start * 3; i < (start + count) * 3; i += 3) { a[i] = a[start * 3]; a[i + 1] = a[start * 3 + 1]; a[i + 2] = a[start * 3 + 2]; }
                p.addUpdateRange(start * 3, count * 3);
                p.needsUpdate = true;
            }
        };

        const build = (key: string, members: Rec[]) => {
            const mat = members[0].mat;
            const uv = usesUv(mat);
            const keep = ['position', 'normal', ...(uv ? ['uv'] : []), ...(mat.vertexColors ? ['color'] : [])];
            const list = members.filter(r => keep.every(n => n === 'normal' || r.geo.attributes[n]));
            if (list.length < 2) return;
            const indexed = list.every(r => !!r.geo.index);
            const geos: THREE.BufferGeometry[] = [];
            for (const r of list) {
                let g = r.geo.clone();
                for (const n of Object.keys(g.attributes)) if (!keep.includes(n)) g.deleteAttribute(n);
                g.morphAttributes = {};
                g.clearGroups();
                if (!indexed && g.index) g = g.toNonIndexed();
                if (!g.attributes.normal) g.computeVertexNormals();
                g.applyMatrix4(r.mesh.matrixWorld);
                geos.push(g);
            }
            const merged = mergeGeometries(geos, false);
            geos.forEach(g => g.dispose());
            if (!merged) return;
            merged.computeBoundingSphere();
            merged.computeBoundingBox();
            const mesh = new THREE.Mesh(merged, mat.clone());
            mesh.matrixAutoUpdate = false;
            mesh.raycast = () => {};
            const b: Batch = { key, mesh, members: list, out: 0 };
            let at = 0;
            list.forEach((r, i) => {
                const n = indexed ? geos[i].index!.count : geos[i].attributes.position.count;
                r.range = [at, n];
                at += n;
                r.batch = b;
                hide(r);
            });
            root.add(mesh);
            batches.add(b);
        };

        const check = (mesh: THREE.Mesh, vis: boolean) => {
            let r = recs.get(mesh);
            const g = mesh.geometry, mat = mesh.material as AnyMat, e = mesh.matrixWorld.elements;
            if (!r) {
                r = {
                    mesh, ok: mergeable(mesh), m: new Float64Array(e), vis, geo: g, pv: ver(g.attributes.position), iv: g.index?.version ?? 0,
                    mat, mv: mat.version, col: colours(mat), op: mat.opacity,
                    age: 0, still: 0, moves: 0, restless: false, seen: frame, mask: 1, batch: null, range: [0, 0], key: null,
                };
                recs.set(mesh, r);
            }
            r.seen = frame;
            r.age++;
            if (!r.ok) return;
            let moved = vis !== r.vis || g !== r.geo || ver(g.attributes.position) !== r.pv || (g.index?.version ?? 0) !== r.iv;
            if (!moved) for (let i = 0; i < 16; i++) if (e[i] !== r.m[i]) { moved = true; break; }
            const looks = mat !== r.mat || mat.version !== r.mv || !sameColours(mat, r.col) || mat.opacity !== r.op;
            if (!moved && !looks) { r.still++; return; }
            r.m.set(e); r.vis = vis; r.geo = g; r.pv = ver(g.attributes.position); r.iv = g.index?.version ?? 0;
            r.mat = mat; r.mv = mat.version; colours(mat, r.col); r.op = mat.opacity; r.key = null;
            r.still = 0;
            if (moved && r.age > SETTLE && ++r.moves >= RESTLESS) r.restless = true;
            if (mat.transparent || Array.isArray(mat)) r.ok = false;
            if (r.batch) leave(r);
        };

        // Plain loops here and below: this runs every frame, and anything it allocates adds to garbage-collection pauses
        const walk = (o: THREE.Object3D, vis: boolean) => {
            const kids = o.children;
            for (let i = 0; i < kids.length; i++) {
                const c = kids[i];
                if (c === root) continue;
                const v = vis && c.visible;
                if ((c as THREE.Mesh).isMesh) check(c as THREE.Mesh, v);
                if (c.children.length) walk(c, v);
            }
        };

        const before = scene.onBeforeRender;
        scene.onBeforeRender = function (renderer, sc, camera, geometry, material, group) {
            before.call(this, renderer, sc, camera, geometry, material, group);
            frame++;
            walk(scene, scene.visible);
            // Meshes gone from the scene leave their merged meshes
            recs.forEach((r, mesh) => { if (r.seen !== frame) { if (r.batch) leave(r); recs.delete(mesh); } });
            if (frame % 10) return;
            // Tidy up: a look with many merged meshes, or a merged mesh mostly emptied, is merged afresh
            const perKey = new Map<string, Batch[]>();
            for (const b of batches) { const l = perKey.get(b.key); if (l) l.push(b); else perKey.set(b.key, [b]); }
            for (const list of perKey.values()) {
                if (list.length >= 4) list.forEach(dissolve);
                else list.forEach(b => { if (b.out * 2 > b.members.length) dissolve(b); });
            }
            // Merge what has been still long enough, look by look, within the time allowed
            const groups = new Map<string, Rec[]>();
            for (const r of recs.values()) {
                if (!r.ok || r.restless || r.batch || !r.vis || r.still < STILL || r.mesh.matrixWorld.determinant() <= 0) continue;
                const k = r.key ?? (r.key = lookKey(r.mat));
                const l = groups.get(k);
                if (l) l.push(r); else groups.set(k, [r]);
            }
            const t0 = performance.now();
            for (const [k, list] of groups) {
                if (list.length < 2) continue;
                build(k, list);
                if (performance.now() - t0 > BUDGET_MS) break;
            }
        };

        return () => {
            scene.onBeforeRender = before;
            [...batches].forEach(dissolve);
            scene.remove(root);
            raycaster.layers.disable(HIDDEN);
        };
    }, [scene, raycaster]);
    return null;
};
