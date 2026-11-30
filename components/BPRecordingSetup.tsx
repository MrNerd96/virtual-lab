import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Text } from '@react-three/drei';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { LABEL_FONT } from './labelFonts';

// The set-up for recording systemic arterial blood pressure (direct method) and respiration in the dog or rabbit,
// drawn from AK Jain Fig. 69.1, with the parts as Jain Ch 69 and CL Ghai Expt 4-18 describe them:
// - a long-paper kymograph on its own bench: a large, power-driven cylinder and a small one that rolls passively on a
//   sliding bed, which can be clamped anywhere along the beam that carries both, with a loop of smoked paper between
//   them;
// - a U-shaped mercury manometer with a movable scale; a float on the mercury of the inner limb carries a thin metal
//   wire with a writing point, held against the paper by a thread with a plumb; the outer limb is joined at its side
//   to a corked pressure bottle of 3.8% sodium citrate (pressure raised with a rubber bulb pump) and at its top,
//   by pressure rubber tubing, to the arterial cannula;
// - an abscissograph whose adjustable writing points rule straight reference lines on the paper;
// - a respiratory pump (respirator) whose stroke, set with a handle, gives the tidal volume;
// - an operating table with the ring of the animal holder and an instrument tray; the arterial and venous cannulas.
// Everything stands on one floor: the kymograph unit on the left, the operating table on the right and the
// respirator on the floor in front, between them. Units are centimetres; the floor is y = 0, +z is the front.
// Not from the books: the exact sizes and the layout of the room, which are our own.

const HIGHLIGHT = '#3b82f6';
type V3 = [number, number, number];

// --- Materials and shapes ---
const glow = (lit: boolean) => (lit ? { emissive: HIGHLIGHT, emissiveIntensity: 0.5 } : {});
const Steel = ({ lit }: { lit: boolean }) => <meshStandardMaterial color={lit ? HIGHLIGHT : '#c9ced3'} metalness={0.9} roughness={0.28} {...glow(lit)} />;
const Paint = ({ lit, color, rough = 0.55 }: { lit: boolean; color: string; rough?: number }) => <meshStandardMaterial color={lit ? HIGHLIGHT : color} roughness={rough} {...glow(lit)} />;
const Glass = ({ lit, opacity = 0.3 }: { lit: boolean; opacity?: number }) => (
    <meshPhysicalMaterial color={lit ? HIGHLIGHT : '#eef6fa'} transparent opacity={lit ? 0.6 : opacity} roughness={0.05} clearcoat={1}
        depthWrite={false} side={THREE.DoubleSide} {...glow(lit)} />
);
const Mercury = () => <meshStandardMaterial color="#d6dade" metalness={1} roughness={0.12} />;
const Bar = ({ a, b, r, children, seg = 12 }: { a: V3; b: V3; r: number; children: React.ReactNode; seg?: number }) => {
    const key = a.join(',') + '|' + b.join(',');
    const { pos, quat, len } = useMemo(() => {
        const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
        return { pos: va.clone().add(vb).multiplyScalar(0.5), quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), len: d.length() };
    }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
    return <mesh position={pos} quaternion={quat}><cylinderGeometry args={[r, r, len, seg, 1]} />{children}</mesh>;
};
const Pipe = ({ pts, r, children, seg = 48 }: { pts: V3[]; r: number; children: React.ReactNode; seg?: number }) => {
    const key = pts.map(p => p.join(',')).join('|');
    const geo = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, 10, false), [key, r, seg]);   // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => geo.dispose(), [geo]);
    return <mesh geometry={geo}>{children}</mesh>;
};
const Box = ({ at, size, children, rot }: { at: V3; size: V3; children: React.ReactNode; rot?: V3 }) => <mesh position={at} rotation={rot}><boxGeometry args={size} />{children}</mesh>;

// Parts are tagged with userData.part, and the pieces within them with userData.sub (the nearest one above the piece
// hit is its name); a solid part wins over glass, so what is inside glass can be picked
export interface PartHit { part: string; sub: string | null }
const partOf = (obj: THREE.Object3D | null): (PartHit & { glass?: boolean }) | null => {
    let sub: string | null = null;
    for (let o = obj; o; o = o.parent) {
        if (sub === null && o.userData.sub) sub = o.userData.sub as string;
        if (o.userData.part) return { part: o.userData.part as string, glass: o.userData.glass as boolean | undefined, sub: sub ?? (o.userData.sub as string | undefined) ?? null };
    }
    return null;
};
const pickHit = (e: ThreeEvent<PointerEvent | MouseEvent>): PartHit | null => {
    const tagged = e.intersections.map(i => partOf(i.object)).filter((p): p is PartHit & { glass?: boolean } => !!p);
    const hit = tagged.find(p => !p.glass) ?? tagged[0];
    return hit ? { part: hit.part, sub: hit.sub } : null;
};
// A named piece within a part, shown in brackets after the part's name when it is pointed at
const Sub = ({ n, children }: { n: string; children: React.ReactNode }) => <group userData={{ sub: n }}>{children}</group>;

// ================= Layout =================
// The kymograph unit is modelled on a surviving long-paper kymograph of this kind (a mahogany bench on castors; a
// steel pillar with a screw jack carrying a cast-iron beam; both cylinders standing on the beam, the large one driven
// from a motor by a belt, a cone pulley and gears), arranged as in Jain's figure.
const TABLE_TOP = 80;                                   // top of the kymograph bench
const BENCH = { x0: -88, x1: 42, z: 30, legX: [-84, 38], legZ: 26 };
const BEAM = { x0: -76, x1: 42, y0: 94, y1: 100, z: 4 };  // the cast-iron beam, half its depth in z
const PILLAR_X = -17;
const CYL_Y0 = 102, CYL_Y1 = 128;                       // both cylinders
const PAPER_Y0 = 103, PAPER_Y1 = 127, PAPER_H = PAPER_Y1 - PAPER_Y0;
const C1 = { x: -62, z: 0, r: 5 };                      // small cylinder, on the sliding bed
const C2 = { x: 28, z: 0, r: 9 };                       // large, driven cylinder
const PAPER_GAP = 0.08;
const BED_TOP = 101.6;                                  // top of the sliding bed, on the beam
// The drive, on the front of the beam: motor pulley -> belt -> cone pulley on the pinion's axle -> pinion -> gear
// wheel of the large cylinder
const DRIVE = { gear: { x: 27.8, r: 4.6 }, pinion: { x: 21.6, r: 1.6 }, y: 97, z: BEAM.z + 1.6, cone: 2.6, motor: { x: 37, y: 88.5, r: 1.2 } };
const ENAMEL = '#2c4a37', WOOD = '#3e1c11', WOOD_TOP = '#4a2315', BRASS = '#b8923a';

// Mercury manometer: zero level of the mercury, and the float's rod, so that the writing point is on the zero line
// (y = BASELINE) at zero pressure. A rise of P mmHg in the system moves each limb by P/2 mmHg, so the float and its
// writing point rise 0.5 cm for every 10 mmHg (Jain: 5 mm on the paper for each 10 mmHg).
const MAN = { inner: 45, outer: 49, z: 16, bend: 77, top: 104, zero: 90, rod: 16 };
const BASELINE = MAN.zero + MAN.rod;                    // 106
const CM_PER_MMHG = 0.05;

const PEN_X = 22;                                       // where the manometer's writing point meets the paper
const ABS_X = -8;                                       // the abscissograph
const ABS_LINES = [106, 111, 116];                      // its writing points that touch the paper: 0, 100 and 200 mmHg

const OT = { x0: 75, x1: 205, z0: -8, z1: 38, top: 102 }; // Brodie operating table: 130 x 46 cm, 102 cm high
const OT_CLEATS = [81, 102, 122, 142, 162, 182, 199];  // cleats along both long edges
const HOLDER_Y = OT.top + 14;                           // height of the horizontal rod of the dog holder
const HOLDER = { x: OT.x1 - 2.5, z: OT.z0 + 2.5 };      // its upright, at the far corner of the head end
const TRAY = { x: OT.x0 + 12, y: OT.top + 34, z: OT.z0 + 5, upX: OT.x0 + 2 };   // on its upright at the foot end
const TableMat = ({ lit }: { lit: boolean }) => <meshStandardMaterial color={lit ? HIGHLIGHT : '#878d92'} metalness={0.5} roughness={0.45} {...(lit ? { emissive: HIGHLIGHT, emissiveIntensity: 0.5 } : {})} />;
const RX = -30, RZ = 76;                                // respirator on the floor, in front of the bench's left end

// ================= The loop of smoked paper =================
// The paper runs round both cylinders: the two straight runs are the outer tangents of the two circles. The path is
// measured so that along the front run it goes towards the small cylinder, the way the paper moves under the pens.
interface BeltPt { x: number; z: number; nx: number; nz: number; s: number }
const BELT = (() => {
    const r1 = C1.r + PAPER_GAP, r2 = C2.r + PAPER_GAP, d = C2.x - C1.x;
    const sn = (r2 - r1) / d, cs = Math.sqrt(1 - sn * sn);
    const phi = Math.atan2(cs, -sn);
    const pts: { x: number; z: number; nx: number; nz: number }[] = [];
    const line = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number, n: number) => {
        for (let i = 0; i < n; i++) { const f = i / n; pts.push({ x: ax + (bx - ax) * f, z: az + (bz - az) * f, nx, nz }); }
    };
    const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n: number) => {
        for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push({ x: cx + r * Math.cos(a), z: cz + r * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) }); }
    };
    const nP = [Math.cos(phi), Math.sin(phi)], nM = [Math.cos(phi), -Math.sin(phi)];
    line(C2.x + r2 * nP[0], C2.z + r2 * nP[1], C1.x + r1 * nP[0], C1.z + r1 * nP[1], nP[0], nP[1], 120);
    arc(C1.x, C1.z, r1, phi, 2 * Math.PI - phi, 40);
    line(C1.x + r1 * nM[0], C1.z + r1 * nM[1], C2.x + r2 * nM[0], C2.z + r2 * nM[1], nM[0], nM[1], 120);
    arc(C2.x, C2.z, r2, 2 * Math.PI - phi, 2 * Math.PI + phi, 60);
    pts.push({ ...pts[0] });
    let s = 0;
    const out: BeltPt[] = pts.map((p, i) => {
        if (i > 0) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
        return { ...p, s };
    });
    const front = { x0: pts[0].x, z0: pts[0].z, slope: (C1.z + r1 * nP[1] - (C2.z + r2 * nP[1])) / (C1.x + r1 * nP[0] - (C2.x + r2 * nP[0])) };
    return { pts: out, length: s, front };
})();
const L = BELT.length;
// z of the front run of paper at a given x, and the path distance from the start of the front run
const frontZ = (x: number) => BELT.front.z0 + (x - BELT.front.x0) * BELT.front.slope;
const frontS = (x: number) => Math.hypot(BELT.front.x0 - x, BELT.front.z0 - frontZ(x));
const PEN_Z = frontZ(PEN_X), PEN_S = frontS(PEN_X);
const ABS_Z = frontZ(ABS_X);

// ================= The record =================
// Paper speed and the pressure in the system. Heart and respiratory rates are rounded so that a whole number of
// waves fits the loop and the record joins up where the paper comes round again. The mercury damps the pulse, so the
// cardiac waves are small; the larger, slower waves follow the strokes of the respirator.
const V = 1.5;                                           // cm/s
const LOOP_T = L / V;
const F_HEART = Math.round(1.8 * LOOP_T) / LOOP_T;       // about 108 a minute
const F_RESP = Math.round((13 / 60) * LOOP_T) / LOOP_T;  // about 13 a minute
const pressure = (t: number) => 112 + 8 * Math.sin(2 * Math.PI * F_HEART * t) + 1.5 * Math.sin(4 * Math.PI * F_HEART * t + 0.9)
    + 6 * Math.sin(2 * Math.PI * F_RESP * t);
// Respiration through the tambour, expiration upward (Jain, p. 332): inspiration takes the first 40% of each breath
const respWave = (phase: number) => {
    const r = ((phase % 1) + 1) % 1;
    return r < 0.4 ? -Math.sin(Math.PI * (r / 0.4)) : Math.sin(Math.PI * ((r - 0.4) / 0.6));
};
const demoResp = (t: number) => respWave(F_RESP * t);
const demoTick = (t: number) => ((t % 5) + 5) % 5 < 0.25;   // time marker: one mark every 5 s

// Where the other writing points write. As in Jain's records: respiration at the top, the blood pressure in the
// middle, and the time and signal markers at the bottom.
export const RESP_Y = 123.4, RESP_AMP = 1.0;            // the tambour's writing point, and cm per unit of breath
export const TIME_Y = 104.9, SIG_Y = 103.8, MARK_DROP = 0.45;
export { BASELINE, CM_PER_MMHG, PAPER_Y0, PAPER_Y1 };
export const PAPER_LOOP = L;
// Before the writing points are lined up they stand a little apart along the paper (cm, + towards the small cylinder)
export const PEN_OFFSET = { tambour: -3.5, time: 3, signal: -2 };
// Path distance of a writing point standing at x on the front run of paper
export const penS = (x: number) => frontS(x);
export const WRITE_X = PEN_X;
export const ABS_WRITE_X = ABS_X;

// Smoked paper: the soot has been scratched away in white by the writing points. The record on the paper at path
// distance σ was written by each writing point when that bit of paper was under it.
const makePaperTexture = () => {
    const W = 4096, H = 512;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#16130f'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) {   // uneven soot
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '90,80,70' : '0,0,0'},${Math.random() * 0.25})`;
        g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 6, 1 + Math.random() * 3);
    }
    const row = (y: number) => (1 - (y - PAPER_Y0) / PAPER_H) * H;
    g.strokeStyle = 'rgba(235,232,225,0.9)'; g.lineWidth = 2;
    for (const y of ABS_LINES) { g.beginPath(); g.moveTo(0, row(y)); g.lineTo(W, row(y)); g.stroke(); }
    g.lineWidth = 2.4; g.strokeStyle = 'rgba(245,243,236,0.95)';
    g.beginPath();
    const N = W * 3;
    for (let i = 0; i <= N; i++) {
        const sigma = (i / N) * L;
        const y = BASELINE + pressure((PEN_S - sigma) / V) * CM_PER_MMHG;
        const x = (i / N) * W;
        if (i === 0) g.moveTo(x, row(y)); else g.lineTo(x, row(y));
    }
    g.stroke();
    // Respiration, time and signal lines (the signal marker at rest draws a straight line)
    const trace = (fy: (t: number) => number) => {
        g.beginPath();
        for (let i = 0; i <= N; i++) {
            const sigma = (i / N) * L, x = (i / N) * W;
            const y = fy((PEN_S - sigma) / V);
            if (i === 0) g.moveTo(x, row(y)); else g.lineTo(x, row(y));
        }
        g.stroke();
    };
    g.lineWidth = 2.2;
    trace(t => RESP_Y + RESP_AMP * demoResp(t));
    trace(t => TIME_Y - (demoTick(t) ? MARK_DROP : 0));
    trace(() => SIG_Y);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
};

// The loop of paper as a ribbon: u runs along the path (0..1), v from the bottom of the paper to the top
const beltGeometry = () => {
    const n = BELT.pts.length;
    const pos = new Float32Array(n * 6), nor = new Float32Array(n * 6), uv = new Float32Array(n * 4);
    const idx: number[] = [];
    BELT.pts.forEach((p, i) => {
        pos.set([p.x, PAPER_Y0, p.z, p.x, PAPER_Y1, p.z], i * 6);
        nor.set([p.nx, 0, p.nz, p.nx, 0, p.nz], i * 6);
        uv.set([p.s / L, 0, p.s / L, 1], i * 4);
        if (i < n - 1) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
};

const SmokedPaper = ({ lit }: { lit: boolean }) => {
    const tex = useMemo(makePaperTexture, []);
    useEffect(() => () => tex.dispose(), [tex]);
    const geo = useMemo(beltGeometry, []);
    useFrame(({ clock }) => { tex.offset.x = -((V * clock.elapsedTime / L) % 1); });
    return (
        <mesh geometry={geo}>
            <meshStandardMaterial map={tex} color={lit ? '#9cc2ff' : '#ffffff'} roughness={0.85} side={THREE.DoubleSide} {...glow(lit)} />
        </mesh>
    );
};

// ================= The live record =================
// For the practical the writing points scratch the record onto the paper as it moves. The paper is divided into
// REC_BINS strips across its length; for each strip and each writing point the lowest and highest point written there
// is kept, in a small float texture that the paper's shader reads to draw the white lines. Rows: 0 = blood pressure
// (r, g) and respiration (b, a); 1 = time marker (r, g) and signal marker (b, a); 2 = where the abscissograph has ruled
// its lines (r).
export const REC_BINS = 4096;
const EMPTY = -1000;
export type RecPen = 'bp' | 'resp' | 'time' | 'signal';
const PEN_SLOT: Record<RecPen, [number, number]> = { bp: [0, 0], resp: [0, 2], time: [1, 0], signal: [1, 2] };
export class SmokedRecord {
    data = new Float32Array(REC_BINS * 3 * 4).fill(EMPTY);
    tex: THREE.DataTexture;
    dirty = true;
    private last: Partial<Record<RecPen | 'abs', number>> = {};
    constructor() {
        this.tex = new THREE.DataTexture(this.data, REC_BINS, 3, THREE.RGBAFormat, THREE.FloatType);
        this.tex.magFilter = THREE.NearestFilter;
        this.tex.minFilter = THREE.NearestFilter;
        this.tex.needsUpdate = true;
    }
    private bin(sigma: number) { return ((Math.floor((sigma / L) * REC_BINS) % REC_BINS) + REC_BINS) % REC_BINS; }
    clear() { this.data.fill(EMPTY); this.last = {}; this.dirty = true; }
    // A writing point at path distance s writes height y, with the paper moved on by `paper` cm. When it enters a new
    // strip that strip is written afresh, so the paper coming round again is written over.
    write(pen: RecPen, s: number, paper: number, y: number) {
        const i = this.bin(s - paper);
        const [row, ch] = PEN_SLOT[pen];
        const k = (row * REC_BINS + i) * 4 + ch;
        if (this.last[pen] !== i) { this.data[k] = y; this.data[k + 1] = y; this.last[pen] = i; }
        else { if (y < this.data[k]) this.data[k] = y; if (y > this.data[k + 1]) this.data[k + 1] = y; }
        this.dirty = true;
    }
    rule(s: number, paper: number) {
        const i = this.bin(s - paper);
        if (this.last.abs === i) return;
        this.data[(2 * REC_BINS + i) * 4] = 1;
        this.last.abs = i;
        this.dirty = true;
    }
    dispose() { this.tex.dispose(); }
}

const LIVE_VERT = /* glsl */ `
varying float vS; varying float vY; varying vec3 vN;
uniform float uL; uniform float uY0; uniform float uH;
void main() {
    vS = uv.x * uL; vY = uY0 + uv.y * uH;
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const LIVE_FRAG = /* glsl */ `
varying float vS; varying float vY; varying vec3 vN;
uniform sampler2D uRec; uniform float uOffset; uniform float uL; uniform float uBins; uniform float uOpacity;
uniform float uAbs[3]; uniform vec3 uTint; uniform float uTintAmt;
vec4 rec(float i, float row) { i = mod(i, uBins); return texture2D(uRec, vec2((i + 0.5) / uBins, (row + 0.5) / 3.0)); }
// Each strip holds the lowest and highest point written in it. Between the middles of neighbouring strips both are
// blended, so the line runs smoothly instead of in steps, and the distance to it is taken square to the line's slope,
// so the line keeps the same width where it climbs steeply.
float hit(vec2 c, vec2 l, vec2 r, float f, float y, float th, float bw) {
    if (c.x < -500.0) return 0.0;
    vec2 a = c, b = c; float t = 0.0;
    if (f < 0.5) { if (l.x > -500.0) a = l; t = f + 0.5; }
    else { if (r.x > -500.0) b = r; t = f - 0.5; }
    float lo = mix(a.x, b.x, t), hi = mix(a.y, b.y, t);
    float slope = 0.5 * ((b.x + b.y) - (a.x + a.y)) / bw;
    float d = max(max(lo - y, y - hi), 0.0) / sqrt(1.0 + slope * slope);
    return 1.0 - smoothstep(th * 0.45, th, d);
}
void main() {
    float sigma = mod(vS - uOffset, uL);
    float u = sigma / uL * uBins;
    float i = floor(u), f = u - i, bw = uL / uBins;
    vec4 c0 = rec(i, 0.0), l0 = rec(i - 1.0, 0.0), r0 = rec(i + 1.0, 0.0);
    vec4 c1 = rec(i, 1.0), l1 = rec(i - 1.0, 1.0), r1 = rec(i + 1.0, 1.0);
    float th = max(0.035, length(vec2(dFdx(vY), dFdy(vY))) * 1.2);
    float w = hit(c0.xy, l0.xy, r0.xy, f, vY, th, bw) + hit(c0.zw, l0.zw, r0.zw, f, vY, th, bw)
            + hit(c1.xy, l1.xy, r1.xy, f, vY, th, bw) + hit(c1.zw, l1.zw, r1.zw, f, vY, th, bw);
    if (rec(i, 2.0).x > 0.5) {
        for (int k = 0; k < 3; k++) w += 1.0 - smoothstep(th * 0.5, th, abs(vY - uAbs[k]));
    }
    float n = fract(sin(dot(floor(vec2(sigma * 16.0, vY * 16.0)), vec2(12.9898, 78.233))) * 43758.5453);
    vec3 soot = vec3(0.07, 0.06, 0.05) + 0.02 * n;
    vec3 col = mix(soot, vec3(0.93, 0.92, 0.88), clamp(w, 0.0, 1.0));
    col *= 0.6 + 0.4 * abs(dot(normalize(vN), normalize(vec3(0.3, 0.5, 0.8))));
    col = mix(col, uTint, uTintAmt);
    gl_FragColor = vec4(col, uOpacity);
}`;

const LivePaper = ({ lit, record, motion }: { lit: boolean; record: SmokedRecord; motion: React.MutableRefObject<BPMotion> }) => {
    const geo = useMemo(beltGeometry, []);
    const mat = useMemo(() => new THREE.ShaderMaterial({
        vertexShader: LIVE_VERT, fragmentShader: LIVE_FRAG, side: THREE.DoubleSide, transparent: true,
        uniforms: {
            uRec: { value: record.tex }, uOffset: { value: 0 }, uL: { value: L }, uBins: { value: REC_BINS }, uY0: { value: PAPER_Y0 },
            uH: { value: PAPER_H }, uOpacity: { value: 1 }, uAbs: { value: ABS_LINES }, uTint: { value: new THREE.Color(HIGHLIGHT) }, uTintAmt: { value: 0 },
        },
    }), [record]);
    useEffect(() => () => { mat.dispose(); geo.dispose(); }, [mat, geo]);
    const mesh = useRef<THREE.Mesh>(null);
    useFrame(() => {
        const m = motion.current;
        if (record.dirty) { record.tex.needsUpdate = true; record.dirty = false; }
        mat.uniforms.uOffset.value = ((m.paperPos % L) + L) % L;
        mat.uniforms.uOpacity.value = m.paperVis;
        mat.uniforms.uTintAmt.value = lit ? 0.35 : 0;
        if (mesh.current) mesh.current.visible = m.paperVis > 0.01;
    });
    return <mesh ref={mesh} geometry={geo} material={mat} />;
};

// What the practical drives, read every frame
export interface BPMotion {
    paperPos: number;        // how far the paper has moved, cm
    paperVis: number;        // the paper being put on (0..1)
    mmHg: number;            // the pressure the float shows
    resp: number;            // the tambour's lever (expiration up)
    timeDown: boolean;       // time marker making its mark
    signalDown: boolean;     // signal marker held down
    align: number;           // the writing points lined up (0..1)
    squeeze: number;         // the rubber bulb being squeezed (0..1)
    respiratorOn: boolean;
    respPhase: number;
    tidalSet: number;        // the respirator's stroke handwheel turned to the dog's setting (0..1)
    bottleClamp: boolean;    // clamp on the tube from the bottle to the manometer
    arteryClamp: boolean;    // clamp on the pressure tube to the arterial cannula
    junction: boolean;       // blood meets the citrate in the bulb of the cannula
    animal: boolean;         // the dog is on the table, its cannulas joined up
}
export const newMotion = (): BPMotion => ({
    paperPos: 0, paperVis: 0, mmHg: 0, resp: 0, timeDown: false, signalDown: false, align: 0, squeeze: 0,
    respiratorOn: false, respPhase: 0, tidalSet: 0.2, bottleClamp: true, arteryClamp: true, junction: false, animal: false,
});
export interface BPLive { motion: React.MutableRefObject<BPMotion>; record: SmokedRecord }

// A rod whose ends are worked out every frame
const LiveRod = ({ ends, r, children }: { ends: () => [V3, V3]; r: number; children: React.ReactNode }) => {
    const ref = useRef<THREE.Mesh>(null);
    const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
    useFrame(() => {
        const m = ref.current;
        if (!m) return;
        const [a, b] = ends();
        const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
        m.position.copy(va.add(vb).multiplyScalar(0.5));
        m.quaternion.setFromUnitVectors(up, d.clone().normalize());
        m.scale.set(1, Math.max(0.001, d.length()), 1);
    });
    return <mesh ref={ref}><cylinderGeometry args={[r, r, 1, 6, 1]} />{children}</mesh>;
};

// A recording cylinder that turns with the paper; spokes on its top show it turning
const Cylinder = ({ c, lit, spindleFrom, paper }: { c: { x: number; z: number; r: number }; lit: boolean; spindleFrom: number; paper: (t: number) => number }) => {
    const drum = useRef<THREE.Group>(null);
    useFrame(({ clock }) => { if (drum.current) drum.current.rotation.y = -paper(clock.elapsedTime) / c.r; });
    const h = CYL_Y1 - CYL_Y0;
    return (
        <group position={[c.x, 0, c.z]}>
            <Sub n="Spindle">
            <Bar a={[0, spindleFrom, 0]} b={[0, CYL_Y1 + 3, 0]} r={0.55}><Steel lit={lit} /></Bar>
            </Sub>
            <Sub n="Drum">
            <group ref={drum}>
                {/* Spun aluminium drum with brass end rings; spokes on the top plate show it turning */}
                <mesh position={[0, CYL_Y0 + h / 2, 0]}><cylinderGeometry args={[c.r, c.r, h, 48, 1, true]} /><meshStandardMaterial color={lit ? HIGHLIGHT : '#b9bec3'} metalness={0.65} roughness={0.32} {...glow(lit)} /></mesh>
                {[CYL_Y0, CYL_Y1].map(y => (
                    <mesh key={y} position={[0, y, 0]}><cylinderGeometry args={[c.r + 0.3, c.r + 0.3, 0.6, 48]} /><Brass lit={lit} /></mesh>
                ))}
                <mesh position={[0, CYL_Y1 + 0.35, 0]}><cylinderGeometry args={[c.r - 0.4, c.r - 0.4, 0.1, 48]} /><meshStandardMaterial color={lit ? HIGHLIGHT : '#9a9fa4'} metalness={0.7} roughness={0.35} {...glow(lit)} /></mesh>
                {[0, 1, 2].map(k => (
                    <Box key={k} at={[0, CYL_Y1 + 0.45, 0]} size={[2 * c.r - 1.2, 0.18, 0.7]} rot={[0, k * Math.PI / 3, 0]}><Brass lit={lit} /></Box>
                ))}
            </group>
            </Sub>
            <Sub n="Spindle nut">
            {/* Knurled brass nut on top of the spindle */}
            <mesh position={[0, CYL_Y1 + 3.4, 0]}><cylinderGeometry args={[1.2, 1.2, 1, 20]} /><Brass lit={lit} /></mesh>
            <mesh position={[0, CYL_Y1 + 0.9, 0]}><cylinderGeometry args={[1.6, 1.6, 0.8, 6]} /><Steel lit={lit} /></mesh>
            </Sub>
        </group>
    );
};

const Brass = ({ lit }: { lit: boolean }) => <meshStandardMaterial color={lit ? HIGHLIGHT : BRASS} metalness={0.85} roughness={0.3} {...glow(lit)} />;
const Enamel = ({ lit, color = ENAMEL }: { lit: boolean; color?: string }) => <meshStandardMaterial color={lit ? HIGHLIGHT : color} metalness={0.25} roughness={0.42} {...glow(lit)} />;
const Blackened = ({ lit }: { lit: boolean }) => <meshStandardMaterial color={lit ? HIGHLIGHT : '#202326'} metalness={0.45} roughness={0.5} {...glow(lit)} />;
const Wood = ({ lit, color = WOOD }: { lit: boolean; color?: string }) => <meshStandardMaterial color={lit ? HIGHLIGHT : color} roughness={0.5} {...glow(lit)} />;

// A toothed brass wheel whose axle points to the front; it turns to the angle given each frame
const SpinGear = ({ at, r, angle, lit, width = 0.7 }: { at: V3; r: number; angle: () => number; lit: boolean; width?: number }) => {
    const g = useRef<THREE.Group>(null);
    useFrame(() => { if (g.current) g.current.rotation.z = angle(); });
    const teeth = Math.max(10, Math.round(r * 6));
    return (
        <group ref={g} position={at}>
            <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[r - 0.15, r - 0.15, width, 36]} /><Brass lit={lit} /></mesh>
            {Array.from({ length: teeth }, (_, i) => {
                const a = (i / teeth) * Math.PI * 2;
                return <Box key={i} at={[Math.cos(a) * r, Math.sin(a) * r, 0]} size={[0.32, 0.36, width]} rot={[0, 0, a]}><Brass lit={lit} /></Box>;
            })}
            {r > 2.5 && [0, 1, 2, 3, 4].map(k => (
                <mesh key={k} position={[Math.cos(k * 1.2566) * r * 0.55, Math.sin(k * 1.2566) * r * 0.55, 0]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[r * 0.17, r * 0.17, width + 0.02, 14]} /><meshStandardMaterial color="#1b2a20" />
                </mesh>
            ))}
            <mesh position={[0, 0, width / 2 + 0.1]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[Math.min(0.7, r * 0.35), Math.min(0.7, r * 0.35), 0.3, 6]} /><Steel lit={lit} /></mesh>
        </group>
    );
};
// A stepped (cone) pulley, to change the speed by moving the belt from step to step
const ConePulley = ({ at, angle, lit }: { at: V3; angle: () => number; lit: boolean }) => {
    const g = useRef<THREE.Group>(null);
    useFrame(() => { if (g.current) g.current.rotation.z = angle(); });
    return (
        <group ref={g} position={at}>
            {[1.4, 2.0, DRIVE.cone].map((r, i) => (
                <mesh key={r} position={[0, 0, -0.6 * (2 - i)]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[r, r, 0.6, 32]} /><Brass lit={lit} /></mesh>
            ))}
            <Box at={[DRIVE.cone * 0.6, 0, 0.32]} size={[0.9, 0.25, 0.05]}><meshStandardMaterial color="#5b4320" /></Box>
        </group>
    );
};

// ================= Mercury manometer =================
// The mercury in each limb, the float on the inner limb, its rod and the metal wire with the writing point, and the
// plumb on its thread. All follow the pressure in the system.
const ManometerLive = ({ litFloat, litPlumb, mmHg }: { litFloat: boolean; litPlumb: boolean; mmHg: (t: number) => number }) => {
    const inner = useRef<THREE.Mesh>(null);
    const outer = useRef<THREE.Mesh>(null);
    const float = useRef<THREE.Group>(null);
    useFrame(({ clock }) => {
        const h = mmHg(clock.elapsedTime) * CM_PER_MMHG;
        const set = (m: THREE.Mesh | null, top: number) => { if (m) { m.scale.y = top - MAN.bend; m.position.y = MAN.bend + (top - MAN.bend) / 2; } };
        set(inner.current, MAN.zero + h);
        set(outer.current, MAN.zero - h);
        if (float.current) float.current.position.y = MAN.zero + h;
    });
    const wireEnd: V3 = [PEN_X + 0.45 - MAN.inner, MAN.rod, PEN_Z + 0.35 - MAN.z];
    const plumbAt: V3 = [(PEN_X - MAN.inner) * 0.3, MAN.rod, (PEN_Z - MAN.z) * 0.3];
    return (
        <group>
            <group userData={{ part: 'manometer' }}>
                <Sub n="Mercury">
                <mesh ref={inner} position={[MAN.inner, MAN.zero, MAN.z]}><cylinderGeometry args={[0.3, 0.3, 1, 14]} /><Mercury /></mesh>
                <mesh ref={outer} position={[MAN.outer, MAN.zero, MAN.z]}><cylinderGeometry args={[0.3, 0.3, 1, 14]} /><Mercury /></mesh>
                <mesh position={[(MAN.inner + MAN.outer) / 2, MAN.bend, MAN.z]} rotation={[0, 0, Math.PI]}>
                    <torusGeometry args={[(MAN.outer - MAN.inner) / 2, 0.3, 10, 24, Math.PI]} /><Mercury />
                </mesh>
                </Sub>
            </group>
            <group ref={float} position={[MAN.inner, MAN.zero, MAN.z]}>
                <group userData={{ part: 'float' }}>
                    {/* Float of a material mercury does not wet, with a curved underside, and its light rod */}
                    <Sub n="Float">
                    <mesh position={[0, 0.35, 0]}><cylinderGeometry args={[0.27, 0.22, 0.7, 14]} /><Paint lit={litFloat} color="#3f3f46" /></mesh>
                    </Sub>
                    <Sub n="Float rod">
                    <Bar a={[0, 0.6, 0]} b={[0, MAN.rod, 0]} r={0.06}><Steel lit={litFloat} /></Bar>
                    </Sub>
                    {/* Thin metal wire to the paper, ending in the writing point */}
                    <Sub n="Wire and writing point">
                    <Bar a={[0, MAN.rod, 0]} b={wireEnd} r={0.05} seg={6}><Steel lit={litFloat} /></Bar>
                    <Bar a={wireEnd} b={[wireEnd[0] - 0.35, MAN.rod - 0.05, wireEnd[2] - 0.35]} r={0.04} seg={6}><Paint lit={litFloat} color="#f59e0b" /></Bar>
                    </Sub>
                    <Sub n="Joint of rod and wire">
                    <mesh position={[0, MAN.rod, 0]}><sphereGeometry args={[0.16, 10, 8]} /><Paint lit={litFloat} color="#b08d57" /></mesh>
                    </Sub>
                </group>
                <group userData={{ part: 'plumb' }}>
                    <Sub n="Thread">
                    <Bar a={plumbAt} b={[plumbAt[0], MAN.rod - 4.5, plumbAt[2]]} r={0.025} seg={5}><meshBasicMaterial color={litPlumb ? HIGHLIGHT : '#f1f5f9'} /></Bar>
                    </Sub>
                    <Sub n="Plumb bob">
                    <mesh position={[plumbAt[0], MAN.rod - 5.1, plumbAt[2]]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.45, 1.3, 14]} /><Paint lit={litPlumb} color="#a16207" rough={0.3} /></mesh>
                    </Sub>
                </group>
            </group>
        </group>
    );
};

// ================= Respirator =================
// Modelled on laboratory respiration pumps of the usual Indian make. A steel frame on swivel castors carries an
// electric motor coupled to a worm reduction gearbox; the gearbox's pulley drives a large flywheel high on the pump
// column by a long belt. A crank on the flywheel's shaft works a connecting rod, which rocks a graduated lever on its
// pivot; the lever drives the piston of the pump in the column. Turning the handwheel moves the point where the
// connecting rod grips the lever along its scale, and so sets the stroke: the tidal volume. Sizes are our own.
const PUMP = {
    x0: RX - 45, x1: RX + 45, zHalf: 14, top: 14,               // frame
    col: { x: RX - 38, w: 9, z0: RZ - 6.5, z1: RZ + 3.5, top: 52 }, // pump column (the pump cylinder is inside it)
    wheel: { x: RX - 42, y: 68, z: RZ - 8, r: 17 },             // flywheel, behind the column, over the lever's grip
    crank: 5, conrod: 12,                                        // crank radius, length of the connecting rod
    pivot: { x: RX - 24, y: 56 },                                // pivot of the graduated lever (lever runs to the left)
    lever: 31, pistonAt: 12,                                     // lever length; piston rod's distance from the pivot
    motor: { x: RX + 10, y: 22, r: 7, len: 16 },
    gearbox: { x: RX + 31, y: 21 },
    pulley: { y: 22, r: 4.5 },
};
const BLUE = '#1f5fae', BLUE_DARK = '#174a88', FRAME = '#1b1d20', MOTOR_GREY = '#9aa0a6';
// Where the connecting rod grips the lever, from the pivot: far out before the stroke is set, 18 cm once set
const gripAt = (tidal: number) => 25 - 7 * tidal;
// The lever's angle for a given turn of the crank: the angle at which the connecting rod reaches the grip point
const leverAt = (th: number, tidal: number) => {
    const d = gripAt(tidal);
    const cx = PUMP.wheel.x + PUMP.crank * Math.cos(th), cy = PUMP.wheel.y + PUMP.crank * Math.sin(th);
    let lo = -0.8, hi = 0.8;
    for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        const sx = PUMP.pivot.x - d * Math.cos(mid), sy = PUMP.pivot.y + d * Math.sin(mid);
        if (Math.hypot(cx - sx, cy - sy) > PUMP.conrod) lo = mid; else hi = mid;
    }
    const phi = (lo + hi) / 2;
    return {
        phi,
        pin: [cx, cy, RZ + 1.7] as V3,
        grip: [PUMP.pivot.x - d * Math.cos(phi), PUMP.pivot.y + d * Math.sin(phi), RZ + 1.7] as V3,
        piston: [PUMP.pivot.x - PUMP.pistonAt * Math.cos(phi), PUMP.pivot.y + PUMP.pistonAt * Math.sin(phi), RZ - 1.5] as V3,
    };
};

const Castor = ({ at, lit }: { at: V3; lit: boolean }) => (
    <group position={at}>
        <Box at={[0, 9.6, 0]} size={[5, 0.6, 5]}><Steel lit={lit} /></Box>
        <mesh position={[0, 8.6, 0]}><cylinderGeometry args={[1.6, 1.8, 1.4, 16]} /><Steel lit={lit} /></mesh>
        {[-1, 1].map(f => <Box key={f} at={[0.6, 5.6, f * 1.35]} size={[2.4, 4.6, 0.35]}><Steel lit={lit} /></Box>)}
        <mesh position={[1, 3.6, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[3.6, 3.6, 2.2, 28]} /><meshStandardMaterial color={lit ? HIGHLIGHT : '#e8611a'} roughness={0.55} /></mesh>
        <mesh position={[1, 3.6, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[1.6, 1.6, 2.4, 18]} /><meshStandardMaterial color="#5f6368" metalness={0.6} roughness={0.4} /></mesh>
    </group>
);

const Respirator = ({ lit, litTidal, phase, tidal }: { lit: boolean; litTidal: boolean; phase: () => number; tidal: () => number }) => {
    const wheel = useRef<THREE.Group>(null);
    const crank = useRef<THREE.Group>(null);
    const pulley = useRef<THREE.Group>(null);
    const lever = useRef<THREE.Group>(null);
    const grip = useRef<THREE.Group>(null);
    useFrame(() => {
        const th = phase(), t = tidal();
        const k = leverAt(th, t);
        if (wheel.current) wheel.current.rotation.z = th;
        if (crank.current) crank.current.rotation.z = th;
        if (pulley.current) pulley.current.rotation.z = th * PUMP.wheel.r / PUMP.pulley.r;
        if (lever.current) lever.current.rotation.z = -k.phi;
        if (grip.current) grip.current.position.x = -gripAt(t);
    });
    const belt = beltLines({ x: PUMP.gearbox.x, y: PUMP.pulley.y, r: PUMP.pulley.r - 0.4 }, { x: PUMP.wheel.x, y: PUMP.wheel.y, r: PUMP.wheel.r - 0.9 }, PUMP.wheel.z);
    const cx = (PUMP.x0 + PUMP.x1) / 2, len = PUMP.x1 - PUMP.x0, z0 = RZ - PUMP.zHalf, z1 = RZ + PUMP.zHalf;
    const C = PUMP.col;
    return (
        <group>
            <group userData={{ part: 'respirator' }}>
                {/* Frame of steel channels, a solid plate under the pump column, and swivel castors */}
                <Sub n="Frame">
                {[z0, z1].map(z => <Box key={z} at={[cx, PUMP.top - 2, z]} size={[len, 4, 3]}><Blackened lit={lit} /></Box>)}
                {[PUMP.x0 + 1.5, PUMP.x1 - 1.5, RX - 2, RX + 22].map(x => <Box key={x} at={[x, PUMP.top - 2, RZ]} size={[3, 4, 2 * PUMP.zHalf]}><Blackened lit={lit} /></Box>)}
                <Box at={[(PUMP.x0 + RX - 22) / 2, PUMP.top - 0.4, RZ]} size={[RX - 22 - PUMP.x0, 0.8, 2 * PUMP.zHalf]}><meshStandardMaterial color={lit ? HIGHLIGHT : FRAME} metalness={0.45} roughness={0.5} {...glow(lit)} /></Box>
                </Sub>
                {/* Mounting plates for the motor and the gearbox, bolted across the frame */}
                <Sub n="Mounting plates">
                {([[RX + 10, 24], [RX + 32.5, 21]] as [number, number][]).map(([x, w]) => (
                    <Box key={x} at={[x, PUMP.top - 0.4, RZ]} size={[w, 0.8, 2 * PUMP.zHalf]}><Blackened lit={lit} /></Box>
                ))}
                </Sub>
                <Sub n="Swivel castors">
                {[[PUMP.x0 + 4, z0 + 3], [PUMP.x0 + 4, z1 - 3], [PUMP.x1 - 4, z0 + 3], [PUMP.x1 - 4, z1 - 3]].map(([x, z]) => <Castor key={`${x}${z}`} at={[x, 0, z]} lit={lit} />)}
                </Sub>
                <Sub n="Bolts">
                {[PUMP.x0 + 6, PUMP.x0 + 16].map(x => [z0 + 4, z1 - 4].map(z => (
                    <mesh key={`${x}${z}`} position={[x, PUMP.top + 0.1, z]}><cylinderGeometry args={[0.6, 0.6, 0.4, 6]} /><Steel lit={lit} /></mesh>
                )))}
                </Sub>

                {/* Pump column (the cylinder inside), its top cap and the gland for the piston rod */}
                <Sub n="Pump column (the pump cylinder is inside)">
                <Box at={[C.x, (PUMP.top + C.top) / 2, (C.z0 + C.z1) / 2]} size={[C.w, C.top - PUMP.top, C.z1 - C.z0]}><Enamel lit={lit} color={BLUE} /></Box>
                <Box at={[C.x, PUMP.top + 1.2, (C.z0 + C.z1) / 2]} size={[C.w + 3, 2.4, C.z1 - C.z0 + 3]}><Enamel lit={lit} color={BLUE_DARK} /></Box>
                <Box at={[C.x, C.top + 0.4, (C.z0 + C.z1) / 2]} size={[C.w + 1, 0.8, C.z1 - C.z0 + 1]}><Steel lit={lit} /></Box>
                </Sub>
                <Sub n="Gland for the piston rod">
                <mesh position={[PUMP.pivot.x - PUMP.pistonAt, C.top + 1.4, RZ - 1.5]}><cylinderGeometry args={[1, 1.2, 1.4, 16]} /><Steel lit={lit} /></mesh>
                </Sub>
                {/* Threaded rod and its bracket on the side of the column */}
                <Sub n="Threaded rod">
                <Bar a={[C.x + C.w / 2 + 0.8, PUMP.top + 4, RZ + 2]} b={[C.x + C.w / 2 + 0.8, C.top - 2, RZ + 2]} r={0.4}><Steel lit={lit} /></Bar>
                {Array.from({ length: 16 }, (_, i) => <mesh key={i} position={[C.x + C.w / 2 + 0.8, PUMP.top + 6 + i * 2, RZ + 2]}><torusGeometry args={[0.42, 0.08, 4, 10]} /><Steel lit={lit} /></mesh>)}
                {[PUMP.top + 4, C.top - 2].map(y => <Box key={y} at={[C.x + C.w / 2 + 0.6, y, RZ + 2]} size={[1.6, 1.2, 2]}><Steel lit={lit} /></Box>)}
                </Sub>
                {/* Guide rods to the lever's pivot block, and the tall rod to the flywheel's bearing */}
                <Sub n="Guide rods and pivot block">
                {[RZ - 4, RZ + 4].map(z => <Bar key={z} a={[PUMP.pivot.x, PUMP.top, z]} b={[PUMP.pivot.x, PUMP.pivot.y - 1, z]} r={0.55}><Steel lit={lit} /></Bar>)}
                <Box at={[PUMP.pivot.x, PUMP.pivot.y - 1, RZ]} size={[3, 2.4, 10.6]}><Enamel lit={lit} color={BLUE} /></Box>
                <Bar a={[PUMP.pivot.x, PUMP.pivot.y, RZ - 1]} b={[PUMP.pivot.x, PUMP.pivot.y, RZ + 2.4]} r={0.45}><Steel lit={lit} /></Bar>
                </Sub>
                <Sub n="Support rod">
                <Bar a={[C.x - C.w / 2 - 1.2, PUMP.top, RZ - 5]} b={[C.x - C.w / 2 - 1.2, PUMP.wheel.y - 1, RZ - 5]} r={0.5}><Steel lit={lit} /></Bar>
                </Sub>
                {/* Bearing of the flywheel's shaft, on a post from the top of the column */}
                <Sub n="Bearing and shaft of the flywheel">
                <Box at={[PUMP.wheel.x, (C.top + PUMP.wheel.y) / 2, RZ - 5]} size={[3, PUMP.wheel.y - C.top, 3]}><Enamel lit={lit} color={BLUE} /></Box>
                <Box at={[PUMP.wheel.x, PUMP.wheel.y, RZ - 5]} size={[5, 5, 3.4]}><Enamel lit={lit} color={BLUE_DARK} /></Box>
                <Bar a={[PUMP.wheel.x, PUMP.wheel.y, PUMP.wheel.z - 1.6]} b={[PUMP.wheel.x, PUMP.wheel.y, RZ + 1.4]} r={0.6}><Steel lit={lit} /></Bar>
                </Sub>

                {/* Flywheel: a large blue pulley with a rim, a web and a boss */}
                <Sub n="Flywheel">
                <group ref={wheel} position={[PUMP.wheel.x, PUMP.wheel.y, PUMP.wheel.z]}>
                    <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[PUMP.wheel.r, PUMP.wheel.r, 2.6, 64, 1, true]} /><Enamel lit={lit} color={BLUE} /></mesh>
                    {[-1, 1].map(s => <mesh key={s} position={[0, 0, s * 1.3]}><torusGeometry args={[PUMP.wheel.r - 0.35, 0.35, 8, 64]} /><Enamel lit={lit} color={BLUE} /></mesh>)}
                    <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[PUMP.wheel.r - 0.6, PUMP.wheel.r - 0.6, 0.8, 64]} /><Enamel lit={lit} color={BLUE} /></mesh>
                    <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[3, 3.4, 3, 28]} /><Enamel lit={lit} color={BLUE_DARK} /></mesh>
                    {[0, 1, 2].map(k => <mesh key={k} position={[Math.cos(k * 2.094) * 9, Math.sin(k * 2.094) * 9, 0.45]}><cylinderGeometry args={[0.45, 0.45, 0.2, 6]} /><Steel lit={lit} /></mesh>)}
                </group>
                </Sub>
                <Sub n="Belt">
                {belt.map(([a, b], i) => <Bar key={i} a={a} b={b} r={0.42} seg={8}><meshStandardMaterial color="#121212" roughness={0.85} /></Bar>)}
                </Sub>

                {/* Crank on the front end of the flywheel's shaft */}
                <Sub n="Crank">
                <group ref={crank} position={[PUMP.wheel.x, PUMP.wheel.y, RZ + 1.2]}>
                    <Box at={[PUMP.crank / 2, 0, 0]} size={[PUMP.crank + 3, 2, 0.9]}><Steel lit={lit} /></Box>
                    <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[1.3, 1.3, 1.1, 18]} /><Steel lit={lit} /></mesh>
                    <mesh position={[PUMP.crank, 0, 0.6]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.5, 0.5, 1.4, 12]} /><Steel lit={lit} /></mesh>
                </group>
                </Sub>
                {/* Connecting rod from the crank pin to the grip on the lever, and the piston rod down into the column */}
                <Sub n="Connecting rod">
                <LiveRod ends={() => { const k = leverAt(phase(), tidal()); return [k.pin, k.grip]; }} r={0.45}><Steel lit={lit} /></LiveRod>
                </Sub>
                <Sub n="Piston rod">
                <LiveRod ends={() => { const k = leverAt(phase(), tidal()); return [k.piston, [k.piston[0], C.top + 1.6, k.piston[2]]]; }} r={0.5}><Steel lit={lit} /></LiveRod>
                </Sub>

                {/* Motor: ribbed casing, end shields, cast foot, terminal box, fan cowl; shaft and coupling */}
                <Sub n="Electric motor">
                <group position={[PUMP.motor.x, PUMP.motor.y, RZ]}>
                    <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[PUMP.motor.r, PUMP.motor.r, PUMP.motor.len - 4, 36]} /><meshStandardMaterial color={lit ? HIGHLIGHT : MOTOR_GREY} metalness={0.5} roughness={0.45} {...glow(lit)} /></mesh>
                    {Array.from({ length: 6 }, (_, i) => <mesh key={i} position={[-5 + i * 2, 0, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[PUMP.motor.r, 0.3, 6, 36]} /><meshStandardMaterial color="#8a9096" metalness={0.5} roughness={0.45} /></mesh>)}
                    {[-1, 1].map(s => <mesh key={s} position={[s * (PUMP.motor.len / 2 - 1), 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[PUMP.motor.r - 0.8, PUMP.motor.r - 0.2, 2, 36]} /><meshStandardMaterial color="#868c92" metalness={0.5} roughness={0.5} /></mesh>)}
                    <mesh position={[-PUMP.motor.len / 2 - 1.2, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[PUMP.motor.r - 1.5, PUMP.motor.r - 1.2, 2.4, 30]} /><meshStandardMaterial color="#7d8389" metalness={0.5} roughness={0.5} /></mesh>
                    <Box at={[0, -PUMP.motor.r + 0.8, 0]} size={[PUMP.motor.len - 2, 2.6, 2 * PUMP.motor.r - 2]}><meshStandardMaterial color="#868c92" metalness={0.5} roughness={0.5} /></Box>
                    <Box at={[0, -PUMP.motor.r - 1.2, 0]} size={[PUMP.motor.len + 2, 1.4, 2 * PUMP.motor.r + 3]}><meshStandardMaterial color="#868c92" metalness={0.5} roughness={0.5} /></Box>
                    <Box at={[0, 2, PUMP.motor.r + 0.8]} size={[4, 4, 2.4]}><meshStandardMaterial color="#868c92" metalness={0.5} roughness={0.5} /></Box>
                    <Bar a={[PUMP.motor.len / 2, 0, 0]} b={[PUMP.gearbox.x - PUMP.motor.x - 4, 0, 0]} r={0.7}><Steel lit={lit} /></Bar>
                    <mesh position={[PUMP.motor.len / 2 + 2.6, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[1.8, 1.8, 2.4, 20]} /><Blackened lit={lit} /></mesh>
                </group>
                </Sub>
                {/* Worm reduction gearbox on its pedestal; its output shaft and pulley at the back */}
                <Sub n="Worm reduction gearbox">
                <group position={[PUMP.gearbox.x, 0, RZ]}>
                    <Box at={[0, PUMP.top + 1, 0]} size={[10, 2, 12]}><Enamel lit={lit} color={BLUE} /></Box>
                    <Box at={[0, PUMP.gearbox.y, 0]} size={[7, 12, 9]}><Enamel lit={lit} color={BLUE} /></Box>
                    <mesh position={[0, PUMP.pulley.y, 4.8]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[2.8, 2.8, 0.8, 24]} /><Enamel lit={lit} color={BLUE_DARK} /></mesh>
                    <mesh position={[-3.8, PUMP.motor.y, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[2.2, 2.2, 0.8, 20]} /><Enamel lit={lit} color={BLUE_DARK} /></mesh>
                    {[[-2.6, 16.5], [2.6, 16.5], [-2.6, 26.5], [2.6, 26.5]].map(([x, y]) => <mesh key={`${x}${y}`} position={[x, y, 4.6]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.35, 0.35, 0.3, 6]} /><Steel lit={lit} /></mesh>)}
                    <Bar a={[0, PUMP.pulley.y, -4.5]} b={[0, PUMP.pulley.y, PUMP.wheel.z - RZ - 1.6]} r={0.7}><Steel lit={lit} /></Bar>
                </group>
                </Sub>
                <Sub n="Gearbox pulley">
                <group ref={pulley} position={[PUMP.gearbox.x, PUMP.pulley.y, PUMP.wheel.z]}>
                    <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[PUMP.pulley.r, PUMP.pulley.r, 2.8, 36]} /><meshStandardMaterial color={lit ? HIGHLIGHT : '#1a1a1a'} metalness={0.3} roughness={0.55} /></mesh>
                    <Box at={[PUMP.pulley.r * 0.55, 0, -1.45]} size={[1.4, 0.5, 0.1]}><meshStandardMaterial color="#555" /></Box>
                </group>
                </Sub>
                {/* Belt-tension screw at the right end */}
                <Sub n="Belt-tension screw">
                <Bar a={[PUMP.gearbox.x - 3, PUMP.top + 1.4, z1 - 3]} b={[PUMP.x1 + 6, PUMP.top + 1.4, z1 - 3]} r={0.45}><Steel lit={lit} /></Bar>
                <group position={[PUMP.x1 + 6.4, PUMP.top + 1.4, z1 - 3]}>
                    <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[2, 2, 0.8, 24]} /><Enamel lit={lit} color={BLUE} /></mesh>
                    <Bar a={[0.4, 1.4, 0]} b={[2, 1.4, 0]} r={0.35}><meshStandardMaterial color="#111" /></Bar>
                </group>
                </Sub>
            </group>

            {/* Graduated lever: it rocks on its pivot; the handwheel moves the grip of the connecting rod along its scale */}
            <group ref={lever} position={[PUMP.pivot.x, PUMP.pivot.y, RZ]}>
                <group userData={{ part: 'tidal' }}>
                    <Sub n="Graduated lever">
                    <Box at={[-PUMP.lever / 2 + 1, 0, 0]} size={[PUMP.lever + 2, 2.6, 1.6]}><Blackened lit={litTidal} /></Box>
                    </Sub>
                    <Sub n="Scale of tidal volume">
                    <Box at={[-PUMP.lever / 2 - 3, 0, 0.85]} size={[18, 1.6, 0.1]}><meshStandardMaterial color={litTidal ? HIGHLIGHT : '#c62828'} roughness={0.45} {...glow(litTidal)} /></Box>
                    {Array.from({ length: 10 }, (_, i) => (
                        <Box key={i} at={[-PUMP.lever / 2 - 11 + i * 1.8, i % 2 ? 0.45 : 0.3, 0.92]} size={[0.12, i % 2 ? 0.7 : 1, 0.04]}><meshBasicMaterial color="#f5f5f5" /></Box>
                    ))}
                    </Sub>
                    {/* Feed screw along the top of the lever, with the handwheel at its outer end */}
                    <Sub n="Feed screw">
                    <Bar a={[-6, 1.8, 0]} b={[-PUMP.lever - 1, 1.8, 0]} r={0.35}><Steel lit={litTidal} /></Bar>
                    {[-6, -PUMP.lever].map(x => <Box key={x} at={[x, 1.6, 0]} size={[1, 1.4, 1.2]}><Steel lit={litTidal} /></Box>)}
                    </Sub>
                    <Sub n="Handwheel">
                    <group position={[-PUMP.lever - 1.6, 1.8, 0]}>
                        <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[3, 3, 0.9, 32]} /><Enamel lit={litTidal} color={BLUE} /></mesh>
                        <mesh position={[-0.6, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[1, 1, 0.8, 16]} /><Enamel lit={litTidal} color={BLUE_DARK} /></mesh>
                        <Bar a={[-0.4, 2.1, 0]} b={[-2.4, 2.1, 0]} r={0.35}><meshStandardMaterial color="#111" /></Bar>
                    </group>
                    </Sub>
                    {/* The grip that the connecting rod is pinned to, moved along by the screw */}
                    <Sub n="Grip of the connecting rod">
                    <group ref={grip} position={[-gripAt(1), 0, 0]}>
                        <Box at={[0, 0.6, 0.6]} size={[2.4, 3.6, 2.6]}><Steel lit={litTidal} /></Box>
                        <Box at={[0, -0.6, 1.3]} size={[0.4, 1.6, 0.06]}><meshBasicMaterial color="#111" /></Box>
                    </group>
                    </Sub>
                </group>
                {/* Pivot boss and the piston rod's eye */}
                <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[1.4, 1.4, 2.2, 18]} /><Steel lit={litTidal} /></mesh>
                <mesh position={[-PUMP.pistonAt, 0, -1.5]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.9, 0.9, 1.6, 14]} /><Steel lit={litTidal} /></mesh>
            </group>
        </group>
    );
};

// Two outer tangents between a pulley and the flywheel, for the drive belt
const beltLines = (a: { x: number; y: number; r: number }, b: { x: number; y: number; r: number }, z: number): [V3, V3][] => {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), base = Math.atan2(dy, dx), off = Math.acos((a.r - b.r) / d);
    return [1, -1].map(s => {
        const ang = base + s * off;
        return [[a.x + a.r * Math.cos(ang), a.y + a.r * Math.sin(ang), z], [b.x + b.r * Math.cos(ang), b.y + b.r * Math.sin(ang), z]] as [V3, V3];
    });
};

// ================= Cannulas =================
// Arterial cannula: three-way glass, with a central bulb; the nozzle goes into the artery, one limb to the
// manometer, the side arm (with a short rubber tube and clip) to remove air bubbles or clots
const Junction = ({ on }: { on: () => boolean }) => {
    const ref = useRef<THREE.Group>(null);
    useFrame(() => { if (ref.current) ref.current.visible = on(); });
    // Blood from the nozzle side meets the citrate in the bulb
    return (
        <group ref={ref}>
            <mesh position={[0.55, 0, 0]} scale={[0.9, 0.85, 0.85]}><sphereGeometry args={[0.9, 16, 12, -Math.PI / 2, Math.PI]} /><meshStandardMaterial color="#9f1239" roughness={0.4} /></mesh>
            <Bar a={[1.3, 0, 0]} b={[4.4, 0, 0]} r={0.2}><meshStandardMaterial color="#9f1239" roughness={0.4} /></Bar>
        </group>
    );
};
const ArterialCannula = ({ lit, junction }: { lit: boolean; junction: () => boolean }) => (
    <group>
        <Junction on={junction} />
        <group userData={{ part: 'arterial-cannula', glass: true }}>
            <Sub n="Limb to the manometer">
            <Bar a={[-4.6, 0, 0]} b={[-1.3, 0, 0]} r={0.32}><Glass lit={lit} opacity={0.5} /></Bar>
            <mesh position={[-4.6, 0, 0]} rotation={[0, 0, Math.PI / 2]}><torusGeometry args={[0.34, 0.1, 8, 16]} /><Glass lit={lit} opacity={0.6} /></mesh>
            </Sub>
            <Sub n="Bulb (blood meets citrate here)">
            <mesh scale={[1.7, 1, 1]}><sphereGeometry args={[0.95, 20, 14]} /><Glass lit={lit} opacity={0.45} /></mesh>
            </Sub>
            <Sub n="Nozzle, in the artery">
            <mesh position={[3, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.32, 0.12, 3.4, 14, 1, true]} /><Glass lit={lit} opacity={0.5} /></mesh>
            </Sub>
            <Sub n="Side arm, for air bubbles and clots">
            <Bar a={[0, 0, 0.6]} b={[0, 0, 2.6]} r={0.28}><Glass lit={lit} opacity={0.5} /></Bar>
            </Sub>
        </group>
        <group userData={{ part: 'arterial-cannula' }}>
            <Sub n="Rubber tube and clip of the side arm">
            <Bar a={[0, 0, 2.3]} b={[0, 0, 4.4]} r={0.36}><Paint lit={lit} color="#8a4b2a" /></Bar>
            <Box at={[0, 0, 3.6]} size={[1.4, 0.4, 0.5]}><Steel lit={lit} /></Box>
            </Sub>
        </group>
    </group>
);
// Venous cannula: a simple glass tube with a nozzle
const VenousCannula = ({ lit }: { lit: boolean }) => (
    <group userData={{ part: 'venous-cannula', glass: true }}>
        <Sub n="Glass tube">
        <Bar a={[-3.2, 0, 0]} b={[1.6, 0, 0]} r={0.3}><Glass lit={lit} opacity={0.55} /></Bar>
        </Sub>
        <Sub n="Nozzle, in the vein">
        <mesh position={[2.6, 0, 0]} rotation={[0, 0, -Math.PI / 2]}><cylinderGeometry args={[0.3, 0.1, 2, 14, 1, true]} /><Glass lit={lit} opacity={0.55} /></mesh>
        </Sub>
        <Sub n="Ridges for the rubber tube">
        {[-3.2, -2.6].map(x => <mesh key={x} position={[x, 0, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[0.32, 0.09, 8, 16]} /><Glass lit={lit} opacity={0.65} /></mesh>)}
        </Sub>
    </group>
);

// ================= Marey's tambour, time marker and signal marker =================
// Each has a light lever whose writing point rests on the paper, in a vertical line with the manometer's writing
// point once they are lined up
const penTip = (dx: number, y: number): V3 => [PEN_X + dx, y, frontZ(PEN_X + dx) + 0.12];
// Marey's tambour of the Abron (Indian) pattern, built from the maker's photograph: a shallow lens-shaped capsule of
// polished metal on the end of a straight metal tube, which is its air inlet and ends behind in a ribbed nozzle for the
// rubber tubing from the tracheal cannula. A sheet of thin rubber is tied over the capsule's face, its loose edges
// hanging in folds round the rim, and a light aluminium disc is stuck on its middle. A steel cross-block on the stand
// rod holds the tube in its lower hole and a flat lever bar in its upper hole. Set up, the bar, the pivot and the lever
// lie in one straight line: the bar runs out at the lever's height to a small block over the capsule's edge, with a
// slotted screw and hex nut on top. The lever starts as a flat strip of metal standing on edge, its end pinned between
// two cheeks of the block, so that it swings up and down; a row of holes along it. A flanged spool stands under the
// strip, a fork on its top pinned through one of the holes (which hole sets the magnification), its broad flange stuck
// on the middle of the rubber; the strip runs on a little past the spool and is carried on as a thin rod ending in a writing point
// bent onto the paper. Air pushed in during expiration lifts the rubber, the spool and the lever; in inspiration they
// fall.
// Real sizes: the capsule 28 mm across (the size Indian makers sell for respiration) and about 1 cm deep; capsule and
// lever together about 14 cm long, as in museum examples
const TAMB = { x: 12.4, y: 121.2, z: 14.2, r: 1.4 };
const NIB = 0.8;                                         // how far the lever's end stands off the paper
const TAMB_MEMBRANE_Y = TAMB.y + 0.55;                   // the top of the rubber over the rim, at rest
const tambEnd = (resp: number) => {
    const t = penTip(0, RESP_Y + RESP_AMP * resp);
    const n = BELT.pts[0];
    return { tip: t, end: [t[0] + n.nx * NIB, t[1] + 0.15, t[2] + n.nz * NIB] as V3 };
};
// Seen from above, the direction from the capsule away from the paper: the pivot, the clamp and the stand lie this way
const TAMB_U: [number, number] = (() => {
    const e = tambEnd(0).end, dx = TAMB.x - e[0], dz = TAMB.z - e[2], l = Math.hypot(dx, dz);
    return [dx / l, dz / l];
})();
// The lever's pivot is on the bracket at the capsule's near edge, so that the pin from the disc meets the lever a
// short way in front of it: the long arm, to the writing point, is about seven times the short arm
const TAMB_ARM = TAMB.r + 0.45;                          // from the pivot to the pin over the centre of the disc
// High enough over the rubber for the spool, which in the photograph is about two and a half strip-widths long
const TAMB_PIVOT: V3 = [TAMB.x + TAMB_U[0] * TAMB_ARM, TAMB.y + 1.45, TAMB.z + TAMB_U[1] * TAMB_ARM];
const TAMB_STAND_D = TAMB.r + 4.2;                       // from the centre of the capsule to the stand rod
const TAMB_STAND: [number, number] = [TAMB.x + TAMB_U[0] * TAMB_STAND_D, TAMB.z + TAMB_U[1] * TAMB_STAND_D];
const TAMB_STEM_Y = TAMB.y + 0.15;                       // height of the side inlet tube, at the capsule's rim
const TAMB_AT = (d: number, dy = 0): V3 => [TAMB_STAND[0] + TAMB_U[0] * d, TAMB_STEM_Y + dy, TAMB_STAND[1] + TAMB_U[1] * d];
// The rubber tubing is pushed over the ribbed nozzle behind the clamp, and leads away from it
const TAMB_START: V3[] = [TAMB_AT(1.2), TAMB_AT(2.9), TAMB_AT(4.2, -0.5)];
const TAMB_YAW_IN = Math.atan2(TAMB_U[1], -TAMB_U[0]);   // turns local +x to point from the stand to the capsule
const LEVER_STRIP = 2.6;                                 // length of the flat holed strip, from its hinge
const STRIP_W = 0.36, STRIP_T = 0.05;                    // its depth (it stands on edge) and thickness
const STRIP_HOLES = [0.8, 1.15, 1.5, TAMB_ARM, 2.25];    // the spool is pinned through the fourth
// The lever's position for a given breath: the writing point, the lever's end, and the point over the membrane
const tambLever = (resp: number) => {
    const { tip, end } = tambEnd(resp);
    const P = TAMB_PIVOT, ex = end[0] - P[0], ez = end[2] - P[2];
    const s = ((TAMB.x - P[0]) * ex + (TAMB.z - P[2]) * ez) / (ex * ex + ez * ez);
    const over: V3 = [P[0] + s * ex, P[1] + s * (end[1] - P[1]), P[2] + s * ez];
    return { tip, end, over };
};
// How far the centre of the rubber has risen (expiration) or sunk (inspiration) from rest
const tambRise = (resp: number) => tambLever(resp).over[1] - tambLever(0).over[1];
// The flanged spool on the rubber, under the hole of the strip it is pinned to, and its height from the rubber to
// the strip's lower edge
const SPOOL_AT: [number, number] = [tambLever(0).over[0], tambLever(0).over[2]];
const SPOOL_H = tambLever(0).over[1] - STRIP_W / 2 - TAMB_MEMBRANE_Y;
const MARKER_STAND: [number, number] = [14, 21];
const markerBody = (y: number): V3 => [14, y, 18.2];

const Tambour = ({ lit, resp, align }: { lit: boolean; resp: () => number; align: () => number }) => {
    const disc = useRef<THREE.Group>(null);
    const dome = useRef<THREE.Mesh>(null);
    const strip = useRef<THREE.Group>(null);
    const whole = useRef<THREE.Group>(null);
    const P = TAMB_PIVOT, S = TAMB_STAND, ys = TAMB_STEM_Y, xb = TAMB_STAND_D - TAMB_ARM, yb = TAMB_PIVOT[1];
    const leverDir = (e: V3) => new THREE.Vector3(e[0] - P[0], e[1] - P[1], e[2] - P[2]).normalize();
    useFrame(() => {
        // Before the writing points are lined up the tambour's stand stands a little along the paper; lining up slides it
        const dx = PEN_OFFSET.tambour * (1 - align());
        if (whole.current) whole.current.position.set(dx, 0, BELT.front.slope * dx);
        // The rubber stretches with the disc: it bulges up in expiration and dips into the capsule in inspiration
        const r = resp(), h = tambRise(r);
        if (dome.current) dome.current.scale.set(TAMB.r - 0.02, Math.abs(h) < 0.004 ? 0.004 : h, TAMB.r - 0.02);
        if (disc.current) disc.current.position.y = TAMB_MEMBRANE_Y + h;
        // The strip stands on edge: turned in plan along the lever, then tilted up or down on its hinge, never rolled
        if (strip.current) {
            const d = leverDir(tambLever(r).end);
            strip.current.rotation.set(0, Math.atan2(-d.z, d.x), Math.atan2(d.y, Math.hypot(d.x, d.z)), 'YZX');
        }
    });
    const lever = () => tambLever(resp());
    const metal = <meshStandardMaterial color={lit ? HIGHLIGHT : '#cfd3d6'} metalness={0.85} roughness={0.25} side={THREE.DoubleSide} {...glow(lit)} />;
    const rubber = (c: string) => <meshStandardMaterial color={lit ? HIGHLIGHT : c} roughness={0.6} side={THREE.DoubleSide} {...glow(lit)} />;
    return (
        <group ref={whole}>
            {/* Stand: base and rod */}
            <Sub n="Stand">
            <mesh position={[S[0], TABLE_TOP + 0.4, S[1]]}><cylinderGeometry args={[2.2, 2.4, 0.8, 20]} /><Paint lit={lit} color="#374151" /></mesh>
            {/* The rod comes up from below into the clamp and ends there, as in the photographs */}
            <Bar a={[S[0], TABLE_TOP, S[1]]} b={[S[0], TAMB_STEM_Y - 0.5, S[1]]} r={0.4}><Steel lit={lit} /></Bar>
            </Sub>
            {/* The Abron (Indian) pattern: a steel cross-block on the stand rod; the capsule's tube passes through its
                lower hole and a flat lever bar through its upper hole, each locked by a knurled screw. When set up the
                bar, the pivot at its forked end and the lever lie in one straight line at the lever's height; an
                adjusting screw with a lock-nut stands on the bar near its end. Local x runs from the stand to the
                capsule. */}
            <group position={[S[0], 0, S[1]]} rotation={[0, TAMB_YAW_IN, 0]}>
                <Sub n="Cross-block clamp">
                <Box at={[0, (ys - 0.8 + yb + 0.45) / 2, 0]} size={[0.9, yb + 0.45 - (ys - 0.8), 0.9]}><Steel lit={lit} /></Box>
                <Box at={[0, ys, 0]} size={[0.9, 0.6, 1.2]}><Steel lit={lit} /></Box>
                <Box at={[0, yb, 0]} size={[0.9, 0.55, 1.2]}><Steel lit={lit} /></Box>
                </Sub>
                <Sub n="Clamping screw">
                <Bar a={[0, yb + 0.25, 0]} b={[0, yb + 0.6, 0]} r={0.09}><Steel lit={lit} /></Bar>
                <mesh position={[0, yb + 0.65, 0]}><cylinderGeometry args={[0.2, 0.2, 0.14, 16]} /><Steel lit={lit} /></mesh>
                </Sub>
                <Sub n="Air inlet tube (holds the capsule)">
                <Bar a={[-2.6, ys, 0]} b={[TAMB_STAND_D - TAMB.r + 0.05, ys, 0]} r={0.25}><Steel lit={lit} /></Bar>
                </Sub>
                <Sub n="Nozzle for the rubber tubing">
                {[-1.4, -1.8, -2.2].map(x => (
                    <mesh key={x} position={[x, ys, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.34, 0.26, 0.34, 16]} /><Steel lit={lit} /></mesh>
                ))}
                </Sub>
                {/* The flat lever bar, in the upper hole, runs straight out at the lever's height to the hinge block */}
                <Sub n="Lever bar">
                <Box at={[(xb - 0.5 - 0.45) / 2, yb, 0]} size={[xb - 0.5 + 0.45, 0.22, 0.6]}><Steel lit={lit} /></Box>
                </Sub>
                {/* A small block on the end of the bar, with two cheeks in front; the end of the strip, on edge, sits
                    between the cheeks on a pin across them, so the strip swings up and down */}
                <Sub n="Hinge block of the lever">
                <Box at={[xb - 0.35, yb + 0.02, 0]} size={[0.45, 0.46, 0.6]}><Steel lit={lit} /></Box>
                {[-1, 1].map(s => <Box key={s} at={[xb - 0.05, yb, s * (STRIP_T / 2 + 0.05)]} size={[0.32, 0.42, 0.08]}><Steel lit={lit} /></Box>)}
                </Sub>
                <Sub n="Hinge pin of the lever">
                <mesh position={[xb, yb, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.035, 0.035, STRIP_T + 0.26, 10]} /><Steel lit={lit} /></mesh>
                {[-1, 1].map(s => <mesh key={s} position={[xb, yb, s * (STRIP_T / 2 + 0.105)]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.07, 0.07, 0.03, 14]} /><Steel lit={lit} /></mesh>)}
                </Sub>
                {/* The screw on top of the block, its hex nut tight on the block and the slotted head just above */}
                <Sub n="Screw and nut on the hinge block">
                <Bar a={[xb - 0.35, yb + 0.25, 0]} b={[xb - 0.35, yb + 0.5, 0]} r={0.055}><Steel lit={lit} /></Bar>
                <mesh position={[xb - 0.35, yb + 0.3, 0]}><cylinderGeometry args={[0.15, 0.15, 0.1, 6]} /><Steel lit={lit} /></mesh>
                <mesh position={[xb - 0.35, yb + 0.53, 0]}><cylinderGeometry args={[0.12, 0.12, 0.08, 14]} /><Steel lit={lit} /></mesh>
                <Box at={[xb - 0.35, yb + 0.575, 0]} size={[0.2, 0.02, 0.03]}><meshStandardMaterial color="#20262b" /></Box>
                </Sub>
            </group>
            {/* Lens-shaped capsule of polished metal, open at the top under the rubber */}
            <Sub n="Capsule">
            <mesh position={[TAMB.x, TAMB.y + 0.4, TAMB.z]}><cylinderGeometry args={[TAMB.r, TAMB.r, 0.3, 48, 1, true]} />{metal}</mesh>
            <mesh position={[TAMB.x, TAMB.y + 0.25, TAMB.z]} scale={[TAMB.r, 0.7, TAMB.r]}><sphereGeometry args={[1, 48, 12, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2]} />{metal}</mesh>
            </Sub>
            {/* The rubber: over the top, rising and falling; rolled over the rim; its edge turned down outside and
                bound with thread */}
            <Sub n="Rubber membrane">
            <mesh ref={dome} position={[TAMB.x, TAMB_MEMBRANE_Y, TAMB.z]} scale={[TAMB.r - 0.02, 0.004, TAMB.r - 0.02]}>
                <sphereGeometry args={[1, 48, 10, 0, 2 * Math.PI, 0, Math.PI / 2]} />{rubber('#e8dfcf')}
            </mesh>
            <mesh position={[TAMB.x, TAMB_MEMBRANE_Y, TAMB.z]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[TAMB.r + 0.01, 0.04, 8, 64]} />{rubber('#e2d8c6')}</mesh>
            <RubberFrill lit={lit} />
            </Sub>
            <Sub n="Thread binding the rubber">
            <mesh position={[TAMB.x, TAMB.y + 0.38, TAMB.z]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[TAMB.r + 0.07, 0.035, 6, 64]} /><meshStandardMaterial color="#6b5440" roughness={0.8} /></mesh>
            </Sub>
            {/* The flanged spool, as in the photograph: a broad flange stuck on the middle of the rubber, a turned body
                about as thick as the strip is deep, and a smaller flange under the strip's lower edge; a fork on top
                takes the strip between its tines, pinned through one of its holes */}
            <Sub n="Flanged spool (joins the rubber to the lever)">
            <group ref={disc} position={[SPOOL_AT[0], TAMB_MEMBRANE_Y, SPOOL_AT[1]]}>
                <mesh position={[0, 0.035, 0]}><cylinderGeometry args={[0.42, 0.42, 0.07, 36]} /><Steel lit={lit} /></mesh>
                <mesh position={[0, 0.08, 0]}><cylinderGeometry args={[0.2, 0.36, 0.05, 30]} /><Steel lit={lit} /></mesh>
                <mesh position={[0, SPOOL_H / 2, 0]}><cylinderGeometry args={[0.17, 0.17, SPOOL_H, 24]} /><Steel lit={lit} /></mesh>
                <mesh position={[0, SPOOL_H - 0.03, 0]}><cylinderGeometry args={[0.24, 0.24, 0.06, 24]} /><Steel lit={lit} /></mesh>
                {/* The fork and its pin, turned to the lever's line */}
                <group position={[0, SPOOL_H, 0]} rotation={[0, TAMB_YAW_IN, 0]}>
                    {[-1, 1].map(s => <Box key={s} at={[0, STRIP_W / 2 + 0.02, s * (STRIP_T / 2 + 0.025)]} size={[0.18, STRIP_W / 2 + 0.16, 0.04]}><Steel lit={lit} /></Box>)}
                    <mesh position={[0, STRIP_W / 2, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.035, 0.035, STRIP_T + 0.16, 10]} /><Steel lit={lit} /></mesh>
                    {[-1, 1].map(s => <mesh key={s} position={[0, STRIP_W / 2, s * (STRIP_T / 2 + 0.065)]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.06, 0.06, 0.025, 12]} /><Steel lit={lit} /></mesh>)}
                </group>
            </group>
            </Sub>
            {/* The lever: the flat strip standing on edge, its rounded end pinned between the cheeks of the hinge block,
                a row of holes through it and the spool's fork pinned at the fourth; then the thin rod and the bent
                writing point */}
            <Sub n="Lever (holes set the magnification)">
            <group ref={strip} position={P}>
                <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[STRIP_W / 2, STRIP_W / 2, STRIP_T, 20]} /><meshStandardMaterial color={lit ? HIGHLIGHT : '#c9ced2'} metalness={0.7} roughness={0.35} {...glow(lit)} /></mesh>
                <Box at={[LEVER_STRIP / 2, 0, 0]} size={[LEVER_STRIP, STRIP_W, STRIP_T]}><meshStandardMaterial color={lit ? HIGHLIGHT : '#c9ced2'} metalness={0.7} roughness={0.35} {...glow(lit)} /></Box>
                {STRIP_HOLES.filter(x => x !== TAMB_ARM).map(x => <mesh key={x} position={[x, 0, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.055, 0.055, STRIP_T + 0.01, 12]} /><meshStandardMaterial color="#20262b" /></mesh>)}
            </group>
            </Sub>
            {/* The thin writing rod, fixed along the last part of the strip and carried on to the paper */}
            <Sub n="Lever">
            <LiveRod ends={() => { const e = lever().end, d = leverDir(e), s = LEVER_STRIP - 0.25; return [[P[0] + d.x * s, P[1] + d.y * s, P[2] + d.z * s], e]; }} r={0.04}><Paint lit={lit} color="#e5e7eb" /></LiveRod>
            </Sub>
            <Sub n="Writing point">
            <LiveRod ends={() => { const l = lever(); return [l.end, l.tip]; }} r={0.03}><Steel lit={lit} /></LiveRod>
            </Sub>
        </group>
    );
};

// The rubber sheet over the face of the capsule: tied round the rim, its loose edges hanging down outside the rim in
// folds, lowest at the four corners of the sheet
const RubberFrill = ({ lit }: { lit: boolean }) => {
    const geo = useMemo(() => {
        const M = 120, R = 5, pos: number[] = [], idx: number[] = [];
        for (let k = 0; k <= R; k++) {
            const t = k / R;
            for (let j = 0; j <= M; j++) {
                const th = (j / M) * 2 * Math.PI, corner = Math.abs(Math.cos(2 * th)) ** 3;
                const drop = t * (0.32 + 0.38 * corner) + 0.05 * t * Math.sin(11 * th);
                const rad = TAMB.r + 0.04 + t * (0.05 + 0.2 * corner) + 0.03 * t * Math.sin(7 * th);
                pos.push(rad * Math.cos(th), -drop, rad * Math.sin(th));
            }
        }
        for (let k = 0; k < R; k++) for (let j = 0; j < M; j++) {
            const a = k * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1;
            idx.push(a, c, b, b, c, d);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
    }, []);
    useEffect(() => () => geo.dispose(), [geo]);
    return (
        <mesh geometry={geo} position={[TAMB.x, TAMB_MEMBRANE_Y, TAMB.z]}>
            <meshStandardMaterial color={lit ? HIGHLIGHT : '#e3d9c4'} roughness={0.65} side={THREE.DoubleSide} {...glow(lit)} />
        </mesh>
    );
};

// Electromagnetic markers: the time marker is worked by a clock and makes a mark every 5 s; the signal marker is
// worked by a key, pressed at the start of each procedure and released at its end
const Marker = ({ lit, y, dx, down, align, color }: { lit: boolean; y: number; dx: number; down: () => boolean; align: () => number; color: string }) => {
    const body = markerBody(y);
    const base: V3 = [body[0] - 0.2, y, body[2] - 1.2];
    return (
        <group>
            <Box at={body} size={[2.6, 0.8, 2]}><Paint lit={lit} color={color} /></Box>
            <Bar a={[MARKER_STAND[0], y, MARKER_STAND[1]]} b={[body[0], y, body[2] + 1]} r={0.2}><Steel lit={lit} /></Bar>
            <LiveRod ends={() => [base, penTip(dx * (1 - align()), y - (down() ? MARK_DROP : 0))]} r={0.05}><Paint lit={lit} color="#e5e7eb" /></LiveRod>
        </group>
    );
};

// ================= The dog =================
// An anaesthetised dog of about 15 kg lies on its back (Jain III-D): the muzzle in the ring of the head holder, the
// tongue pulled out of the mouth so that it cannot slip back and block the larynx, and the legs tied to the cleats
// with string. The neck is opened in the midline (III-E): the tracheal cannula is tied into the trachea and joined by
// a Y-piece to the tambour and the respirator, and both carotids and vagi are looped with ligatures; the wound is
// covered with gauze soaked in Ringer. In the groin of the near hind leg the femoral artery (to the manometer) and the
// femoral vein (for drugs and saline) are cannulated, the vein medial to the artery.
// Lying on its back, the dog's dorsal side (back, top of the head) is down against the table and its ventral side
// (throat, chest, belly) is uppermost.
const FUR = '#b07a48', FUR_DARK = '#7d5330', FUR_LIGHT = '#e6cda6', MUZZLE = '#6e4a30', PAD = '#2b2522';
const GAUZE = '#f3f1e8', THREAD = '#f5f5f4';
const DOG_Z = 15;
const HEAD_DX = 1.5;                                     // the head drawn forward, the neck stretched out
// The dog is modelled lying on a table top at height DOG_T0, and is set on the Brodie table by DOG_OFF
const DOG_T0 = 78;
const SURF = DOG_T0 + 0.35;                              // the table's surface, in the dog's frame
export const DOG_OFF: V3 = [10, OT.top - DOG_T0, 0];
const W = (p: V3): V3 => [p[0] + DOG_OFF[0], p[1] + DOG_OFF[1], p[2] + DOG_OFF[2]];
const Ell = ({ at, s, color, lit, rot, rough = 0.9 }: { at: V3; s: V3; color: string; lit: boolean; rot?: V3; rough?: number }) => (
    <mesh position={at} scale={s} rotation={rot}><sphereGeometry args={[1, 32, 20]} /><Paint lit={lit} color={color} rough={rough} /></mesh>
);

// Short coat: fine light and dark strokes lying along the hair, tiling seamlessly; used as both colour and bump map,
// so that the colour given by the surface shows through with the texture of the hair
let furTex: THREE.CanvasTexture | null = null;
const furTexture = () => {
    if (furTex) return furTex;
    const S = 512, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d')!;
    g.fillStyle = 'rgb(214,214,214)';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 16000; i++) {
        const x = Math.random() * S, y = Math.random() * S, len = 6 + Math.random() * 10, ang = (Math.random() - 0.5) * 0.45;
        const v = Math.round(160 + Math.random() * 95);
        g.strokeStyle = `rgba(${v},${v},${v},0.6)`;
        g.lineWidth = 0.7 + Math.random() * 0.9;
        const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
        for (const ox of [0, -S, S]) for (const oy of [0, -S, S]) {
            if ((ox && x + dx < S && x + dx > 0) || (oy && y + dy < S && y + dy > 0 && y > 2 && y < S - 2)) continue;
            g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + dx, y + oy + dy); g.stroke();
        }
    }
    furTex = new THREE.CanvasTexture(cv);
    furTex.wrapS = furTex.wrapT = THREE.RepeatWrapping;
    furTex.colorSpace = THREE.SRGBColorSpace;
    furTex.anisotropy = 8;
    return furTex;
};
const FurMat = ({ lit, color = '#ffffff', vertex = false }: { lit: boolean; color?: string; vertex?: boolean }) => {
    const t = furTexture();
    return <meshStandardMaterial map={t} bumpMap={t} bumpScale={0.35} vertexColors={vertex} color={lit ? HIGHLIGHT : color} roughness={0.95} {...glow(lit)} />;
};

// A smooth surface lofted along a path: at each point of the path a ring, square to the path, whose half-depth is
// `a` on the side facing up and `b` on the side facing down, and whose half-width is `w`. `shape` swells or narrows
// the ring here and there (cheeks, lips, shoulders); `color` paints it.
interface LoftKey { p: V3; a: number; b: number; w: number }
interface LoftOpts {
    n: number; m: number; tile: number; vTiles: number;
    color: (x: number, c: number, s: number, t: number) => THREE.Color;
    shape?: (x: number, c: number, s: number) => number;
}
const UP = new THREE.Vector3(0, 1, 0);
const buildLoft = (keys: LoftKey[], o: LoftOpts) => {
    const path = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.p)), false, 'catmullrom', 0.5);
    const rad = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(k.a, k.b, k.w)), false, 'catmullrom', 0.5);
    const frame = (t: number) => {
        const P = path.getPoint(t), T = path.getTangent(t).normalize();
        const N = UP.clone().addScaledVector(T, -UP.dot(T));
        if (N.lengthSq() < 1e-6) N.set(1, 0, 0);
        N.normalize();
        const B = new THREE.Vector3().crossVectors(T, N);
        const r = rad.getPoint(t);
        return { P, N, B, a: Math.max(0.02, r.x), b: Math.max(0.02, r.y), w: Math.max(0.02, r.z) };
    };
    const point = (f: ReturnType<typeof frame>, th: number) => {
        const c = Math.cos(th), s = Math.sin(th), k = o.shape ? o.shape(f.P.x, c, s) : 1;
        return f.P.clone().addScaledVector(f.N, (c > 0 ? f.a : f.b) * c * k).addScaledVector(f.B, f.w * s * k);
    };
    const { n: N, m: M } = o, cols = M + 1;
    const pos = new Float32Array((N + 1) * cols * 3), col = new Float32Array((N + 1) * cols * 3), uv = new Float32Array((N + 1) * cols * 2);
    let len = 0, prev = path.getPoint(0);
    for (let i = 0; i <= N; i++) {
        const t = i / N, f = frame(t);
        if (i > 0) len += f.P.distanceTo(prev);
        prev = f.P;
        for (let j = 0; j <= M; j++) {
            // The seam of each ring is on its underside, where it does not show
            const th = Math.PI + (j / M) * 2 * Math.PI, q = point(f, th), k = i * cols + j;
            pos.set([q.x, q.y, q.z], k * 3);
            const cc = o.color(f.P.x, Math.cos(th), Math.sin(th), t);
            col.set([cc.r, cc.g, cc.b], k * 3);
            uv.set([len / o.tile, (j / M) * o.vTiles], k * 2);
        }
    }
    const idx: number[] = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
        const a = i * cols + j, b = a + 1, c2 = a + cols, d = b + cols;
        idx.push(a, b, c2, b, d, c2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // A point on the surface at a given x along the path (the path must run steadily along x), and angle from the top
    const at = (x: number, th: number, out = 0) => {
        let lo = 0, hi = 1;
        const rising = path.getPoint(1).x > path.getPoint(0).x;
        for (let it = 0; it < 40; it++) {
            const mid = (lo + hi) / 2;
            if ((path.getPoint(mid).x < x) === rising) lo = mid; else hi = mid;
        }
        const f = frame((lo + hi) / 2), q = point(f, th);
        if (out) q.add(q.clone().sub(f.P).normalize().multiplyScalar(out));
        return q;
    };
    return { geo, at };
};
type Loft = ReturnType<typeof buildLoft>;
const LoftMesh = ({ loft, lit, fur = true, rough = 0.95 }: { loft: Loft; lit: boolean; fur?: boolean; rough?: number }) => {
    useEffect(() => () => loft.geo.dispose(), [loft]);
    return (
        <mesh geometry={loft.geo}>
            {fur ? <FurMat lit={lit} vertex /> : <meshStandardMaterial vertexColors color={lit ? HIGHLIGHT : '#ffffff'} roughness={rough} {...glow(lit)} />}
        </mesh>
    );
};
const cFur = new THREE.Color(FUR), cDark = new THREE.Color(FUR_DARK), cLight = new THREE.Color(FUR_LIGHT), cMuzzle = new THREE.Color(MUZZLE);
const scratch = new THREE.Color();
const smooth01 = THREE.MathUtils.smoothstep;
const gauss = (x: number, m: number, s: number) => Math.exp(-(((x - m) / s) ** 2));
const k = (x: number, y: number, z: number, a: number, b: number, w: number): LoftKey => ({ p: [x, y, z], a, b, w });

// Body from the rump to the neck: x, centre height, half-depth up (belly side), down (back), half-width
const BODY: LoftKey[] = ([
    [92, 86.4, 0.3, 0.3, 0.3], [93, 86.4, 3.2, 3.6, 3.8], [94.5, 86.4, 5, 5.4, 5.8], [96.5, 86.5, 6.2, 7, 7.4],
    [100, 86.6, 7.2, 8, 8.9], [103, 86.6, 7.4, 8.1, 9.2], [108, 86.6, 7, 8, 8.4], [113, 86.5, 6.4, 7.9, 8.2],
    [119, 86.6, 7.2, 8.1, 8.6], [126, 87.4, 9, 8.8, 9.4], [133, 88.2, 10.3, 9.4, 9.9], [139, 88.5, 10.8, 9.8, 10],
    [144, 88.2, 10, 9.6, 10.2], [148, 87.6, 8.8, 9.2, 9.8], [152, 86.4, 6.8, 7.8, 7.6], [156, 85.3, 5.6, 6.6, 6.2],
    [159, 84.9, 4.4, 6.1, 5.7], [162, 84.5, 3.6, 5.6, 5.2], [164.5, 84.2, 3.2, 5.3, 4.9],
] as number[][]).map(([x, y, a, b, w]) => k(x, y, DOG_Z, a, b, w));
const BODY_OPTS: LoftOpts = {
    n: 170, m: 56, tile: 25, vTiles: 2,
    // Darker along the back and sides, the pale underside of chest, belly and throat uppermost, faint mottling
    color: (x, c) => {
        scratch.copy(cFur).lerp(cDark, 0.75 * smooth01(-c, 0.05, 0.75));
        scratch.lerp(cLight, smooth01(c, 0.3, 0.8) * smooth01(x, 99, 108));
        return scratch.multiplyScalar(1 + 0.04 * Math.sin(0.45 * x + 2.5 * c) + 0.03 * Math.sin(1.3 * x - 2 * c));
    },
    // The shoulder blades and hips swell the sides a little, and the ribs show faintly over the chest
    shape: (x, c, s) => {
        const lat = s * s;
        const ribs = x > 124 && x < 150 ? Math.sin(Math.PI * (x - 124) / 26) * Math.max(0, Math.abs(s) - 0.3) * Math.sin(2 * Math.PI * (x - 124) / 2.6) : 0;
        return 1 + 0.05 * gauss(x, 145, 3.5) * lat + 0.04 * gauss(x, 102, 3.5) * lat + 0.007 * ribs;
    },
};

// Head of a medium-sized dog from the back of the skull to the tip of the nose, lying on its back (the top of the head
// down, the lower jaw up), held with the neck stretched out so that the muzzle is lifted off the table. The skull is
// domed and broad over the cheek bones; at the stop the forehead drops to the bridge of the nose; the muzzle is about
// two-fifths of the head's length and nearly as deep as it is wide, tapering only a little to the nose. The upper
// lips hang over the sides of the lower jaw, and the lower jaw is narrower than the skull, closing in to the chin.
const HEAD: LoftKey[] = ([
    [158.5, 84.6, 2.8, 4, 3.8], [160, 85, 2.7, 5.4, 5], [162, 85.2, 2.8, 6.2, 5.6], [164.5, 85.2, 3, 6.4, 5.9],
    [167, 85, 3, 6, 5.5], [169, 84.3, 3.5, 4.9, 4.4], [170.5, 83.9, 3.7, 3.9, 3.5], [172.5, 83.8, 3.6, 3.6, 3.25],
    [175, 83.7, 3.4, 3.4, 3], [177, 83.6, 3.2, 3.15, 2.75], [178.6, 83.6, 2.7, 2.8, 2.45], [179.6, 83.6, 1.8, 2, 1.9],
    [180.1, 83.6, 0.25, 0.3, 0.35],
] as number[][]).map(([x, y, a, b, w]) => k(x + HEAD_DX, y, DOG_Z, a, b, w));
// The line of the mouth on each side: with the dog on its back the lower jaw is uppermost, so the line, low on the
// side of the face of a standing dog, is above the middle
const LIP_C = 0.35;
const HEAD_OPTS: LoftOpts = {
    n: 140, m: 64, tile: 25, vTiles: 1,
    color: (x0, c) => {
        const x = x0 - HEAD_DX;
        scratch.copy(cFur).lerp(cDark, 0.55 * smooth01(-c, 0.1, 0.8));
        scratch.lerp(cLight, 0.75 * smooth01(c, 0.45, 0.9) * (1 - smooth01(x, 166, 170)));
        scratch.lerp(cMuzzle, 0.7 * smooth01(x, 172.5, 178.5));
        return scratch;
    },
    shape: (x0, c, s) => {
        const x = x0 - HEAD_DX;
        const lips = smooth01(x, 170, 172.5) * (1 - smooth01(x, 177.8, 179.6));
        // The lower jaw is narrower than the skull, its two sides closing in towards the chin
        const jaw = smooth01(c, 0.45, 0.95) * smooth01(x, 163.5, 166) * (1 - smooth01(x, 178.5, 180));
        return 1
            + 0.1 * gauss(c, LIP_C - 0.15, 0.25) * lips                 // the upper lips over the lower jaw
            + 0.06 * gauss(x, 164.5, 2.2) * s * s                        // cheek bones
            + 0.06 * gauss(x, 169, 1.1) * gauss(c, -0.55, 0.3)           // brows over the eyes
            - 0.04 * gauss(x, 169.6, 1.4) * gauss(c, -1, 0.25)           // the stop, between the eyes
            - 0.18 * jaw * s * s
            + 0.04 * gauss(x, 177.3, 1.1) * smooth01(c, 0.6, 1);         // chin
    },
};

// The ears hang from the sides of the skull and lie on the table; the half-depth is the thickness of the ear
const EAR = (s: number): LoftKey[] => ([
    [161.5, 84.2, 4.6, 0.5, 2.4], [161.2, 82.2, 6.4, 0.38, 3.2], [160.8, 80, 7.9, 0.3, 3.6], [160.4, 78.85, 9.6, 0.28, 3.6],
    [160.2, 78.75, 11.4, 0.26, 3], [160.1, 78.72, 12.6, 0.22, 1.6], [160.1, 78.72, 13.1, 0.1, 0.3],
] as number[][]).map(([x, y, w, t, hw]) => k(x + HEAD_DX, y, DOG_Z + s * w, t, t, hw));
const EAR_OPTS: LoftOpts = {
    n: 50, m: 24, tile: 15, vTiles: 1,
    color: (_x, _c, _s, t) => scratch.copy(cFur).lerp(cDark, 0.55 + 0.3 * t),
};
// The tongue, pulled out at the side of the mouth, hanging down beside the muzzle
const TONGUE: LoftKey[] = ([
    [174, 84.8, 1.8, 0.35, 0.9], [175.6, 85, 3.3, 0.4, 1.2], [176.8, 84, 4, 0.42, 1.2], [177.6, 82.6, 4.35, 0.4, 1.15],
    [178.1, 81.5, 4.5, 0.36, 0.95], [178.35, 80.9, 4.55, 0.25, 0.55], [178.45, 80.65, 4.55, 0.08, 0.15],
] as number[][]).map(([x, y, w, t, hw]) => k(x + HEAD_DX, y, DOG_Z + w, t, t, hw));
const cTongue = new THREE.Color('#cf6f78'), cTongueDark = new THREE.Color('#b55a65');
const TONGUE_OPTS: LoftOpts = {
    n: 40, m: 20, tile: 10, vTiles: 1,
    color: (_x, c) => scratch.copy(cTongue).lerp(cTongueDark, gauss(c, 1, 0.12)),
};

// Legs from the shoulder or hip to the paw: a muscular upper part tapering to a slim lower leg
// The forelimbs are drawn back along the sides of the chest and tied there, out of the way of the neck
const FORE = (s: number): LoftKey[] => ([
    [147.5, 87.6, 7, 4.2, 4.4, 3.9], [145, 88, 10, 3.7, 3.8, 3.4], [141, 87.6, 11.6, 2.6, 2.7, 2.4],
    [136.5, 86.4, 12.6, 2.1, 2.2, 2], [132, 84.5, 13.3, 1.7, 1.75, 1.6], [128.5, 82.6, 13.8, 1.3, 1.35, 1.3],
    [126.6, 81.4, 14.1, 1.2, 1.25, 1.25], [125.2, 80.8, 14.3, 1.25, 1.15, 1.35],
] as number[][]).map(([x, y, w, a, b, hw]) => k(x, y, DOG_Z + s * w, a, b, hw));
const HIND = (s: number): LoftKey[] => ([
    [103.5, 86, 6, 4.9, 5, 4.6], [99.5, 86.5, 7.8, 4.7, 4.5, 4.3], [96, 86.5, 9.4, 4.2, 4, 3.8],
    [92.5, 86.1, 11, 3, 2.9, 2.8], [89.5, 85.2, 12.2, 2.4, 2.4, 2.2], [86.5, 83.8, 13.2, 1.9, 1.9, 1.7],
    [83.8, 82, 14, 1.35, 1.45, 1.3], [81.6, 80.9, 14.6, 1.2, 1.2, 1.2], [80.2, 80.4, 15, 1.25, 1.15, 1.35],
] as number[][]).map(([x, y, w, a, b, hw]) => k(x, y, DOG_Z + s * w, a, b, hw));
const LEG_OPTS: LoftOpts = {
    n: 70, m: 28, tile: 18, vTiles: 1,
    color: (x, c) => scratch.copy(cFur).lerp(cDark, 0.5 * smooth01(-c, 0.1, 0.8)).lerp(cLight, 0.35 * smooth01(c, 0.5, 0.95))
        .multiplyScalar(1 + 0.03 * Math.sin(0.7 * x)),
};
const FORE_PAW = (s: number) => ({ at: [123.8, 80, DOG_Z + s * 14.5] as V3, yaw: Math.atan2(-0.7 * s, -4.7), carpus: [128.5, 82.6, DOG_Z + s * 13.8] as V3 });
const HIND_PAW = (s: number) => ({ at: [78.7, 79.55, DOG_Z + s * 15.3] as V3, yaw: Math.atan2(-1.3 * s, -5.1), hock: [83.8, 82, DOG_Z + s * 14] as V3 });
const TAIL: LoftKey[] = ([
    [94, 83, 0, 1.8, 1.9, 1.9], [90.5, 80.9, 0.4, 1.5, 1.5, 1.55], [86.5, 79.9, 1.6, 1.15, 1.15, 1.2],
    [82.5, 79.45, 3.6, 0.85, 0.85, 0.9], [79.2, 79.2, 6.2, 0.6, 0.6, 0.62], [77.4, 79.05, 8.4, 0.35, 0.35, 0.38],
    [76.9, 79, 9.1, 0.08, 0.08, 0.1],
] as number[][]).map(([x, y, w, a, b, hw]) => k(x, y, DOG_Z + w, a, b, hw));
const TAIL_OPTS: LoftOpts = {
    n: 50, m: 20, tile: 15, vTiles: 1,
    color: (_x, c, _s, t) => scratch.copy(cFur).lerp(cDark, 0.4 + 0.3 * t).lerp(cLight, 0.3 * smooth01(c, 0.5, 0.95)),
};

// A paw: four toes with their claws, the digital pads and the larger pad behind them. Local x points along the
// paw to the toes, local y to the pads.
const TOES: [number, number][] = [[1.9, -1.15], [2.35, -0.42], [2.35, 0.42], [1.9, 1.15]];
const Paw = ({ at, yaw, padsUp, lit }: { at: V3; yaw: number; padsUp: boolean; lit: boolean }) => (
    <group position={at} rotation={[0, yaw, 0]}>
        <group rotation={[padsUp ? 0 : Math.PI, 0, 0]}>
            <mesh scale={[2.1, 1.05, 1.65]}><sphereGeometry args={[1, 28, 18]} /><FurMat lit={lit} color={FUR} /></mesh>
            {TOES.map(([x, z], i) => (
                <React.Fragment key={i}>
                    <mesh position={[x, -0.05, z]} scale={[0.85, 0.72, 0.52]}><sphereGeometry args={[1, 18, 12]} /><FurMat lit={lit} color={FUR} /></mesh>
                    <mesh position={[x + 0.1, 0.58, z]} scale={[0.5, 0.2, 0.4]}><sphereGeometry args={[1, 14, 10]} /><Paint lit={lit} color={PAD} rough={0.6} /></mesh>
                    <mesh position={[x + 0.85, -0.1, z]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[0.16, 0.6, 8]} /><Paint lit={lit} color="#3a3330" rough={0.4} /></mesh>
                </React.Fragment>
            ))}
            <mesh position={[0.25, 0.92, 0]} scale={[0.85, 0.22, 1.05]}><sphereGeometry args={[1, 18, 12]} /><Paint lit={lit} color={PAD} rough={0.6} /></mesh>
        </group>
    </group>
);
// A loop of string round a leg, square to the leg
const Loop = ({ at, dir, r }: { at: V3; dir: V3; r: number }) => {
    const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...dir).normalize()), [dir]);
    return <mesh position={at} quaternion={q}><torusGeometry args={[r, 0.09, 6, 20]} /><meshStandardMaterial color="#e7dcc3" roughness={0.9} /></mesh>;
};

// The ring of the dog holder round the muzzle, just behind the nose, and the top of the jaw under its screw
const RING = { x: 180.6, y: 83.6, r: 3.4, jaw: 86.1 };
// The margins of the eyelids round the almond-shaped opening of the eye, in the eye's own frame
const EYE_RIM: V3[] = Array.from({ length: 25 }, (_, i) => {
    const t = (i / 24) * 2 * Math.PI;
    return [Math.cos(t), 0.27 * Math.sin(t) * (1 - 0.15 * Math.cos(t)), 0.24] as V3;
});
// The near groin, where the femoral vessels are cannulated
export const FEMORAL = { artery: [96.5, 91.5, 24.3] as V3, vein: [96.8, 90.75, 22.2] as V3 };
// The tracheal cannula and its Y-piece: the limb towards the head goes to the respirator, the other to the tambour
const TRACHEA = { x: 157, top: 95.2, limb: 3.2, rise: 1.8 };
const Y_RESP: V3 = [TRACHEA.x + TRACHEA.limb, TRACHEA.top + TRACHEA.rise, DOG_Z];
const Y_TAMB: V3 = [TRACHEA.x - TRACHEA.limb, TRACHEA.top + TRACHEA.rise, DOG_Z];

// The chest and belly rise in inspiration and fall in expiration, with the tambour's lever (expiration up)
const DogBody = ({ loft, lit, resp }: { loft: Loft; lit: boolean; resp: () => number }) => {
    const base = useMemo(() => (loft.geo.attributes.position.array as Float32Array).slice(), [loft]);
    const last = useRef(NaN);
    useFrame(() => {
        const r = resp();
        if (Math.abs(r - last.current) < 0.004) return;
        last.current = r;
        const p = loft.geo.attributes.position as THREE.BufferAttribute, arr = p.array as Float32Array;
        for (let i = 0; i < arr.length; i += 3) {
            const x = base[i], w = gauss(x, 140, 9) + 0.6 * gauss(x, 118, 10);
            arr[i + 1] = SURF + (base[i + 1] - SURF) * (1 - 0.035 * r * w);
            arr[i + 2] = DOG_Z + (base[i + 2] - DOG_Z) * (1 - 0.012 * r * w);
        }
        p.needsUpdate = true;
    });
    return <LoftMesh loft={loft} lit={lit} />;
};

const Dog = ({ lit, resp }: { lit: boolean; resp: () => number }) => {
    const L = useMemo(() => ({
        body: buildLoft(BODY, BODY_OPTS), head: buildLoft(HEAD, HEAD_OPTS), tongue: buildLoft(TONGUE, TONGUE_OPTS),
        tail: buildLoft(TAIL, TAIL_OPTS),
        ears: [-1, 1].map(s => buildLoft(EAR(s), EAR_OPTS)),
        fore: [-1, 1].map(s => buildLoft(FORE(s), LEG_OPTS)),
        hind: [-1, 1].map(s => buildLoft(HIND(s), LEG_OPTS)),
    }), []);
    // Lines on the surface: the mouth, and the ligatures round the carotids and vagi coming out from under the gauze
    const lines = useMemo(() => {
        const side = (s: number, c: number) => (s > 0 ? Math.acos(c) : 2 * Math.PI - Math.acos(c));
        const v = (q: THREE.Vector3): V3 => [q.x, q.y, q.z];
        const mouth = [-1, 1].map(s => Array.from({ length: 12 }, (_, i) => v(L.head.at(169.8 + HEAD_DX + i * 0.85, side(s, LIP_C), 0.02))));
        const ligatures = [-1, 1].flatMap(s => [155.6, 158.4].map(x => [22, 38, 58, 82].map((deg, i) => v(L.body.at(x + i * 0.3, side(s, Math.cos(deg * Math.PI / 180)), 0.1)))));
        const eyes = [-1, 1].map(s => {
            const th = side(s, -0.42), q = L.head.at(168.6 + HEAD_DX, th, 0.05), n = L.head.at(168.6 + HEAD_DX, th, 1).sub(q).normalize();
            return { at: v(q), quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n) };
        });
        const neckTop = L.body.at(156.5, 0).y;
        // Whiskers: rows on the upper lips below the line of the mouth, a few over each eye and under the chin, each
        // standing out from the skin and sweeping back
        const rnd = (i: number) => { const f = Math.sin(i * 12.9898) * 43758.5453; return f - Math.floor(f); };
        const whisker = (x: number, c: number, s: number, i: number, len: number): V3[] => {
            const th = side(s, c), base = L.head.at(x + HEAD_DX, th, 0.02), n = L.head.at(x + HEAD_DX, th, 1).sub(base).normalize();
            const dir = n.clone().multiplyScalar(0.75).add(new THREE.Vector3(-0.55, 0.1 * (rnd(i) - 0.5), 0.15 * (rnd(i + 7) - 0.5))).normalize();
            const l = len * (0.8 + 0.4 * rnd(i + 3));
            const mid = base.clone().addScaledVector(dir, l * 0.5), end = base.clone().addScaledVector(dir, l).add(new THREE.Vector3(0, -0.12 * l, 0));
            return [v(base), v(mid), v(end)];
        };
        const whiskers: { pts: V3[]; light: boolean }[] = [];
        let wi = 0;
        for (const s of [-1, 1]) {
            for (const [r, c] of [[0, LIP_C - 0.25], [1, LIP_C - 0.45], [2, LIP_C - 0.65]] as [number, number][]) {
                for (const x of [174.2, 175.4, 176.6, 177.8]) whiskers.push({ pts: whisker(x - r * 0.3, c, s, wi++, 3.2 - r * 0.3), light: rnd(wi) > 0.6 });
            }
            for (const x of [167.6, 168.2, 168.8]) whiskers.push({ pts: whisker(x, -0.68, s, wi++, 2.4), light: false });
            whiskers.push({ pts: whisker(176.8, 0.82, s, wi++, 1.8), light: true });
        }
        const corners = [-1, 1].map(s => v(L.head.at(169.9 + HEAD_DX, side(s, LIP_C), 0.05)));
        return { mouth, ligatures, eyes, neckTop, whiskers, corners };
    }, [L]);
    return (
        <group>
            <Sub n="Chest and belly (rise and fall with breathing)">
            <DogBody loft={L.body} lit={lit} resp={resp} />
            </Sub>
            <Sub n="Head">
            <LoftMesh loft={L.head} lit={lit} />
            </Sub>
            <Sub n="Tail">
            <LoftMesh loft={L.tail} lit={lit} />
            </Sub>
            <Sub n="Ear">
            {L.ears.map((e, i) => <LoftMesh key={`e${i}`} loft={e} lit={lit} />)}
            </Sub>
            <Sub n="Forelimb">
            {L.fore.map((e, i) => <LoftMesh key={`f${i}`} loft={e} lit={lit} />)}
            </Sub>
            <Sub n="Hind limb">
            {L.hind.map((e, i) => <LoftMesh key={`h${i}`} loft={e} lit={lit} />)}
            </Sub>
            {/* The tongue, pulled out of the mouth (Jain III-D 2) */}
            <Sub n="Tongue, pulled out">
            <LoftMesh loft={L.tongue} lit={lit} fur={false} rough={0.4} />
            </Sub>
            {/* Nose leather with its comma-shaped nostrils, and the groove from them to the upper lip */}
            <Sub n="Nose">
            <Ell lit={lit} at={[179.75 + HEAD_DX, 83.35, DOG_Z]} s={[1.05, 1.6, 2.05]} color={PAD} rough={0.45} />
            {[-1, 1].map(s => <Ell key={`n${s}`} lit={lit} at={[180.65 + HEAD_DX, 83.25, DOG_Z + s * 0.78]} s={[0.22, 0.45, 0.38]} rot={[s * 0.5, 0, 0]} color="#0b0908" rough={0.6} />)}
            <Box at={[180.62 + HEAD_DX, 84.35, DOG_Z]} size={[0.1, 1.1, 0.12]} rot={[0, 0, -0.15]}><meshStandardMaterial color="#0b0908" /></Box>
            </Sub>
            {/* The mouth: the black margins of the lips along each side, and the folds at the corners */}
            <Sub n="Lips">
            {lines.mouth.map((pts, i) => (
                <Pipe key={`m${i}`} pts={pts} r={0.13} seg={36}><meshStandardMaterial color="#1a1310" roughness={0.45} /></Pipe>
            ))}
            {lines.corners.map((c, i) => <Ell key={`mc${i}`} lit={lit} at={c} s={[0.45, 0.3, 0.28]} color="#1a1310" rough={0.45} />)}
            </Sub>
            {/* Whiskers */}
            <Sub n="Whiskers">
            {lines.whiskers.map((w, i) => (
                <Pipe key={`w${i}`} pts={w.pts} r={0.022} seg={8}><meshStandardMaterial color={w.light ? '#e9e3d6' : '#2a221d'} roughness={0.5} /></Pipe>
            ))}
            </Sub>
            {/* The eyes of the anaesthetised dog: the lids almost closed, a slit of the moist dark eye showing between
                their black margins, and the third eyelid drawn across at the inner corner */}
            <Sub n="Eye (third eyelid across)">
            {lines.eyes.map((e, i) => (
                <group key={`y${i}`} position={e.at} quaternion={e.quat}>
                    <group rotation={[0, 0, (i === 0 ? -1 : 1) * 0.18]}>
                        <mesh position={[0, 0, -0.1]} scale={[1.3, 0.78, 0.34]}><sphereGeometry args={[1, 24, 14]} /><Paint lit={lit} color={FUR_DARK} rough={0.85} /></mesh>
                        <mesh position={[0, 0, 0.16]} scale={[0.95, 0.24, 0.2]}><sphereGeometry args={[1, 24, 12]} /><meshPhysicalMaterial color="#1b120c" roughness={0.06} clearcoat={1} clearcoatRoughness={0.05} /></mesh>
                        <mesh position={[0.62, -0.02, 0.2]} scale={[0.32, 0.17, 0.1]}><sphereGeometry args={[1, 14, 10]} /><meshPhysicalMaterial color="#c48a84" roughness={0.25} clearcoat={0.6} /></mesh>
                        <Pipe pts={EYE_RIM} r={0.055} seg={40}><meshStandardMaterial color="#20140d" roughness={0.5} /></Pipe>
                    </group>
                </group>
            ))}
            </Sub>
            {/* Paws: with the legs drawn out straight, the paws rest on their pads */}
            <Sub n="Paw">
            {[-1, 1].map(s => {
                const f = FORE_PAW(s), h = HIND_PAW(s);
                return (
                    <React.Fragment key={`p${s}`}>
                        <Paw at={f.at} yaw={f.yaw} padsUp={false} lit={lit} />
                        <Paw at={h.at} yaw={h.yaw} padsUp={false} lit={lit} />
                    </React.Fragment>
                );
            })}
            </Sub>
            {/* The strings that tie the legs to the cleats, looped round the wrists and hocks */}
            <Sub n="String tying the leg to a cleat">
            {[-1, 1].map(s => {
                const edge = s > 0 ? OT.z1 - 0.3 : OT.z0 + 0.3, cleat = s > 0 ? OT.z1 + 1.4 : OT.z0 - 1.4;
                const c = FORE_PAW(s).carpus, h = HIND_PAW(s).hock;
                const cs: V3 = [c[0], c[1], c[2] + s * 1.45], hs: V3 = [h[0], h[1], h[2] + s * 1.5];
                return (
                    <React.Fragment key={`s${s}`}>
                        <Loop at={c} dir={[-3.5, -1.9, 0.5 * s]} r={1.45} />
                        <Loop at={h} dir={[-2.7, -1.8, 0.8 * s]} r={1.55} />
                        <Pipe pts={[cs, [cs[0] - 3, SURF + 1.2, (cs[2] + edge) / 2], [114, 78.6, edge], [112, DOG_T0 - 1.8, cleat]]} r={0.09} seg={24}>
                            <meshStandardMaterial color="#e7dcc3" roughness={0.9} />
                        </Pipe>
                        <Pipe pts={[hs, [hs[0] + 2, SURF + 1.2, (hs[2] + edge) / 2], [88, 78.6, edge], [92, DOG_T0 - 1.8, cleat]]} r={0.09} seg={24}>
                            <meshStandardMaterial color="#e7dcc3" roughness={0.9} />
                        </Pipe>
                    </React.Fragment>
                );
            })}
            </Sub>
            {/* The thermometer in the rectum (Jain III-D 3) */}
            <Sub n="Rectal thermometer">
            <Bar a={[93.5, 85.5, DOG_Z]} b={[83.5, 88.5, DOG_Z - 0.6]} r={0.22}><meshPhysicalMaterial color="#eef6fa" transparent opacity={0.6} roughness={0.05} /></Bar>
            <Bar a={[93, 85.6, DOG_Z]} b={[89.5, 86.7, DOG_Z - 0.2]} r={0.1}><meshStandardMaterial color="#b91c1c" /></Bar>
            </Sub>
            {/* Gauze soaked in Ringer over the neck wound, and over the groin */}
            <Sub n="Gauze soaked in Ringer">
            <Ell lit={lit} at={[156.5, lines.neckTop + 0.15, DOG_Z]} s={[4.8, 0.6, 3.8]} color={GAUZE} />
            <Ell lit={lit} at={[101.5, 91.5, 22.8]} s={[3.8, 0.55, 3.2]} color={GAUZE} />
            </Sub>
            {/* Ligatures round each carotid artery and vagus nerve, their ends left out from under the gauze */}
            <Sub n="Ligature round a carotid artery or vagus nerve">
            {lines.ligatures.map((pts, i) => (
                <Pipe key={`g${i}`} pts={pts} r={0.06} seg={16}><meshStandardMaterial color={THREAD} roughness={0.9} /></Pipe>
            ))}
            </Sub>
        </group>
    );
};

// Tracheal cannula tied into the trachea, joined by a short rubber sleeve to a glass Y-piece
const TrachealCannula = ({ lit }: { lit: boolean }) => (
    <group>
        <group userData={{ part: 'tracheal-cannula', glass: true }}>
            <Sub n="Tracheal cannula">
            <Bar a={[TRACHEA.x, 90.6, DOG_Z]} b={[TRACHEA.x, 93.6, DOG_Z]} r={0.42}><Glass lit={lit} opacity={0.55} /></Bar>
            <Bar a={[TRACHEA.x, 93.9, DOG_Z]} b={[TRACHEA.x, TRACHEA.top, DOG_Z]} r={0.36}><Glass lit={lit} opacity={0.55} /></Bar>
            </Sub>
            <Sub n="Y-piece (to the respirator and the tambour)">
            <Bar a={[TRACHEA.x, TRACHEA.top, DOG_Z]} b={Y_RESP} r={0.36}><Glass lit={lit} opacity={0.55} /></Bar>
            <Bar a={[TRACHEA.x, TRACHEA.top, DOG_Z]} b={Y_TAMB} r={0.36}><Glass lit={lit} opacity={0.55} /></Bar>
            <mesh position={[TRACHEA.x, TRACHEA.top, DOG_Z]}><sphereGeometry args={[0.5, 14, 10]} /><Glass lit={lit} opacity={0.55} /></mesh>
            </Sub>
        </group>
        <group userData={{ part: 'tracheal-cannula' }}>
            <Sub n="Rubber sleeve">
            <Bar a={[TRACHEA.x, 93.2, DOG_Z]} b={[TRACHEA.x, 94.4, DOG_Z]} r={0.55}><Paint lit={lit} color="#1f1f1f" /></Bar>
            </Sub>
            <Sub n="Ligature round the trachea">
            <mesh position={[TRACHEA.x, 92.75, DOG_Z]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.47, 0.07, 6, 16]} /><meshStandardMaterial color={THREAD} /></mesh>
            </Sub>
        </group>
    </group>
);

// While the camera is being turned, panned or zoomed, parts are not picked under the pointer: testing the whole set-up
// on every movement of the mouse would slow the camera down
const PauseHoverWhileMoving = () => {
    const controls = useThree(st => st.controls) as unknown as THREE.EventDispatcher<{ start: object; end: object }> | null;
    const setEvents = useThree(st => st.setEvents);
    useEffect(() => {
        if (!controls) return;
        const off = () => setEvents({ enabled: false }), on = () => setEvents({ enabled: true });
        controls.addEventListener('start', off);
        controls.addEventListener('end', on);
        return () => { controls.removeEventListener('start', off); controls.removeEventListener('end', on); on(); };
    }, [controls, setEvents]);
    return null;
};

// Moves its contents along the front run of the paper by dx(), as the writing points are lined up
const AlongPaper = ({ dx, children }: { dx: () => number; children: React.ReactNode }) => {
    const ref = useRef<THREE.Group>(null);
    useFrame(() => { const d = dx(); if (ref.current) ref.current.position.set(d, 0, BELT.front.slope * d); });
    return <group ref={ref}>{children}</group>;
};

// Shows its contents only while `when` holds; hidden parts cannot be picked
const Shown = ({ when, children }: { when: () => boolean; children: React.ReactNode }) => {
    const ref = useRef<THREE.Group>(null);
    useFrame(() => {
        const g = ref.current;
        if (!g) return;
        const v = when();
        if (g.visible === v) return;
        g.visible = v;
        g.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).raycast = v ? THREE.Mesh.prototype.raycast : () => {}; });
    });
    return <group ref={ref}>{children}</group>;
};

// ================= The whole set-up =================
export const BPRecordingSetup = React.memo(({ active, onHover, onSelect, onSub, live }: {
    active: string | null;
    onHover: (id: string | null) => void;
    onSelect: (id: string) => void;
    onSub?: (hit: PartHit | null, clicked: boolean) => void;   // the piece within the part that is pointed at
    live?: BPLive;
}) => {
    const lit = (id: string) => active === id;
    const sides = [-1, 1];
    // Without a practical driving it, the set-up runs on its own: the paper moves and the record is already on it
    const m = live?.motion;
    const paperAt = (t: number) => (m ? m.current.paperPos : V * t);
    const mmHgAt = (t: number) => (m ? m.current.mmHg : pressure(t));
    const respNow = () => (m ? m.current.resp : demoResp(performance.now() / 1000));
    const alignNow = () => (m ? m.current.align : 1);
    const timeNow = () => (m ? m.current.timeDown : demoTick(performance.now() / 1000));
    const signalNow = () => (m ? m.current.signalDown : false);
    const respPhaseNow = () => (m ? m.current.respPhase : 2 * Math.PI * F_RESP * performance.now() / 1000);
    const tidalNow = () => (m ? m.current.tidalSet : 1);
    const junctionNow = () => (m ? m.current.junction : true);
    const animalNow = () => (m ? m.current.animal : true);
    const noAnimal = () => !animalNow();
    // Bulb, clamps and the respirator follow the practical
    const bulb = useRef<THREE.Mesh>(null);
    const bottleClamp = useRef<THREE.Mesh>(null);
    const arteryClamp = useRef<THREE.Mesh>(null);
    const arteryClampDog = useRef<THREE.Mesh>(null);
    useFrame((_, dt) => {
        if (!m) return;
        const s = m.current;
        if (s.respiratorOn) s.respPhase += dt * 2 * Math.PI * (13 / 60);
        if (bulb.current) bulb.current.scale.set(1 - 0.25 * s.squeeze, 1.6 * (1 + 0.05 * s.squeeze), 1 - 0.25 * s.squeeze);
        if (bottleClamp.current) bottleClamp.current.visible = s.bottleClamp;
        if (arteryClamp.current) arteryClamp.current.visible = s.arteryClamp;
        if (arteryClampDog.current) arteryClampDog.current.visible = s.arteryClamp;
    });
    // Before the animal is on the table the cannulas and tube ends lie on the table (and the venous cannula on the
    // tray); once it is, they are joined to it
    const art = FEMORAL.artery, ven = FEMORAL.vein;
    const artLimb: V3 = [art[0] - 4.6, art[1], art[2]];

    return (
        <group
            onPointerMove={e => { e.stopPropagation(); const h = pickHit(e); onHover(h?.part ?? null); onSub?.(h, false); }}
            onPointerOut={() => { onHover(null); onSub?.(null, false); }}
            onClick={e => { e.stopPropagation(); const h = pickHit(e); if (h) { onSub?.(h, true); onSelect(h.part); } }}
        >
            <PauseHoverWhileMoving />
            {/* ================= Kymograph bench: mahogany, on castors at one end ================= */}
            <group userData={{ part: 'stand' }}>
                <Sub n="Bench top">
                <Box at={[(BENCH.x0 + BENCH.x1) / 2, TABLE_TOP - 2, 0]} size={[BENCH.x1 - BENCH.x0, 4, 2 * BENCH.z]}><Wood lit={lit('stand')} color={WOOD_TOP} /></Box>
                <Box at={[(BENCH.x0 + BENCH.x1) / 2, TABLE_TOP - 4.4, 0]} size={[BENCH.x1 - BENCH.x0 - 1.2, 0.8, 2 * BENCH.z - 1.2]}><Wood lit={lit('stand')} /></Box>
                </Sub>
                <Sub n="Legs and castors">
                {BENCH.legX.map((x, li) => sides.map(sz => (
                    <React.Fragment key={`${x}${sz}`}>
                        <Box at={[x, li === 0 ? 42 : 38, sz * BENCH.legZ]} size={[6, li === 0 ? 68 : 76, 6]}><Wood lit={lit('stand')} /></Box>
                        {li === 0 ? (
                            // Castor: a fork and a wheel under each leg at the left end
                            <group position={[x, 0, sz * BENCH.legZ]}>
                                <Box at={[0, 7.4, 0]} size={[4, 0.8, 4]}><Steel lit={lit('stand')} /></Box>
                                {[-1, 1].map(f => <Box key={f} at={[0, 5.2, f * 1.3]} size={[1.6, 4, 0.4]}><Steel lit={lit('stand')} /></Box>)}
                                <mesh position={[0, 3.5, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[3.5, 3.5, 2, 24]} /><meshStandardMaterial color={lit('stand') ? HIGHLIGHT : '#1c1c1c'} roughness={0.8} /></mesh>
                                <mesh position={[0, 3.5, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[1.2, 1.2, 2.2, 16]} /><Steel lit={lit('stand')} /></mesh>
                            </group>
                        ) : (
                            <mesh position={[x, 0.6, sz * BENCH.legZ]}><cylinderGeometry args={[2.6, 2.8, 1.2, 18]} /><meshStandardMaterial color="#1c1c1c" roughness={0.8} /></mesh>
                        )}
                    </React.Fragment>
                )))}
                </Sub>
                {/* Aprons under the top, a drawer at the front, and stretchers low down */}
                <Sub n="Aprons and drawer">
                {sides.map(sz => <Box key={`a${sz}`} at={[(BENCH.legX[0] + BENCH.legX[1]) / 2, TABLE_TOP - 9, sz * (BENCH.legZ + 1.5)]} size={[BENCH.legX[1] - BENCH.legX[0] - 6, 9, 2]}><Wood lit={lit('stand')} /></Box>)}
                {BENCH.legX.map(x => <Box key={`e${x}`} at={[x, TABLE_TOP - 9, 0]} size={[2, 9, 2 * BENCH.legZ - 6]}><Wood lit={lit('stand')} /></Box>)}
                <Box at={[-25, TABLE_TOP - 9, BENCH.legZ + 2.65]} size={[30, 6.4, 0.5]}><Wood lit={lit('stand')} color={WOOD_TOP} /></Box>
                <mesh position={[-25, TABLE_TOP - 9, BENCH.legZ + 3.2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.6, 0.6, 0.8, 14]} /><Brass lit={lit('stand')} /></mesh>
                </Sub>
                <Sub n="Stretchers">
                {BENCH.legX.map(x => <Box key={`s${x}`} at={[x, 18, 0]} size={[3, 4, 2 * BENCH.legZ - 6]}><Wood lit={lit('stand')} /></Box>)}
                <Box at={[(BENCH.legX[0] + BENCH.legX[1]) / 2, 18, 0]} size={[BENCH.legX[1] - BENCH.legX[0] - 3, 4, 3]}><Wood lit={lit('stand')} /></Box>
                </Sub>

                {/* Steel pillar on a cast base, with a screw jack and its handwheel to raise or lower the beam */}
                <Sub n="Pillar and screw jack">
                <mesh position={[PILLAR_X, TABLE_TOP + 0.7, 0]}><cylinderGeometry args={[5.5, 6.5, 1.4, 28]} /><Enamel lit={lit('stand')} /></mesh>
                <mesh position={[PILLAR_X, TABLE_TOP + 4, 0]}><cylinderGeometry args={[2.4, 3, 5.4, 20]} /><Enamel lit={lit('stand')} /></mesh>
                <Bar a={[PILLAR_X, TABLE_TOP + 6, 0]} b={[PILLAR_X, BEAM.y0 - 1.6, 0]} r={1.5} seg={20}><Steel lit={lit('stand')} /></Bar>
                {[0, 1, 2, 3, 4, 5].map(i => <mesh key={i} position={[PILLAR_X, TABLE_TOP + 7.5 + i * 0.6, 0]}><torusGeometry args={[1.5, 0.12, 6, 20]} /><Steel lit={lit('stand')} /></mesh>)}
                </Sub>
                <Sub n="Handwheel of the jack">
                <group position={[PILLAR_X, TABLE_TOP + 5.2, 0]}>
                    <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[5, 0.4, 10, 36]} /><Enamel lit={lit('stand')} /></mesh>
                    {[0, 1, 2, 3].map(k => <Box key={k} at={[0, 0, 0]} size={[10, 0.5, 0.7]} rot={[0, k * Math.PI / 4 + Math.PI / 8, 0]}><Enamel lit={lit('stand')} /></Box>)}
                    <Bar a={[5, 0, 0]} b={[5, 2.6, 0]} r={0.4}><meshStandardMaterial color="#1c1c1c" /></Bar>
                </group>
                </Sub>
                <Sub n="Head of the pillar">
                <Box at={[PILLAR_X, BEAM.y0 - 1, 0]} size={[7, 2, 2 * BEAM.z + 1]}><Enamel lit={lit('stand')} /></Box>
                </Sub>

                {/* Cast-iron beam carrying both cylinders, with a slot along its left part for the sliding bed */}
                <Sub n="Beam">
                <Box at={[(BEAM.x0 + BEAM.x1) / 2, (BEAM.y0 + BEAM.y1) / 2, 0]} size={[BEAM.x1 - BEAM.x0, BEAM.y1 - BEAM.y0 - 1.2, 2 * BEAM.z - 2]}><Enamel lit={lit('stand')} /></Box>
                {[BEAM.y1 - 0.6, BEAM.y0 + 0.6].map(y => <Box key={y} at={[(BEAM.x0 + BEAM.x1) / 2, y, 0]} size={[BEAM.x1 - BEAM.x0, 1.2, 2 * BEAM.z]}><Enamel lit={lit('stand')} /></Box>)}
                {[BEAM.x0 + 0.5, BEAM.x1 - 0.5, -40, 0, 14].map(x => <Box key={x} at={[x, (BEAM.y0 + BEAM.y1) / 2, 0]} size={[1, BEAM.y1 - BEAM.y0, 2 * BEAM.z]}><Enamel lit={lit('stand')} /></Box>)}
                <Box at={[-56.5, BEAM.y1 + 0.02, 0]} size={[35, 0.06, 1.6]}><meshStandardMaterial color="#0d1610" /></Box>
                {[-70, -60, -50, -44].map(x => <Box key={x} at={[x, BEAM.y1 - 0.3, BEAM.z + 0.05]} size={[0.15, 0.5, 0.05]}><meshBasicMaterial color="#d7d2c4" /></Box>)}
                </Sub>
            </group>

            {/* ================= Drive: motor, belt, cone pulley and gears, turning with the paper ================= */}
            <group userData={{ part: 'gearbox' }}>
                <Sub n="Gears and cone pulley">
                <SpinGear at={[DRIVE.gear.x, DRIVE.y, DRIVE.z]} r={DRIVE.gear.r} angle={() => paperAt(performance.now() / 1000) / C2.r} lit={lit('gearbox')} />
                <SpinGear at={[DRIVE.pinion.x, DRIVE.y, DRIVE.z]} r={DRIVE.pinion.r} angle={() => -paperAt(performance.now() / 1000) / C2.r * DRIVE.gear.r / DRIVE.pinion.r} lit={lit('gearbox')} />
                <ConePulley at={[DRIVE.pinion.x, DRIVE.y, DRIVE.z + 1.6]} angle={() => -paperAt(performance.now() / 1000) / C2.r * DRIVE.gear.r / DRIVE.pinion.r} lit={lit('gearbox')} />
                <Bar a={[DRIVE.pinion.x, DRIVE.y, BEAM.z]} b={[DRIVE.pinion.x, DRIVE.y, DRIVE.z + 2]} r={0.3} seg={10}><Steel lit={lit('gearbox')} /></Bar>
                {/* Gear guard bracket */}
                <Box at={[DRIVE.gear.x, DRIVE.y - DRIVE.gear.r - 0.8, BEAM.z + 0.9]} size={[3, 1, 1.8]}><Enamel lit={lit('gearbox')} /></Box>
                </Sub>
                {/* Motor slung under the beam, its pulley and the round belt to the cone pulley */}
                <Sub n="Motor and its cone pulley">
                <Box at={[DRIVE.motor.x, BEAM.y0 - 1.6, 0]} size={[4, 2.2, 5]}><Enamel lit={lit('gearbox')} /></Box>
                <mesh position={[DRIVE.motor.x, DRIVE.motor.y, -0.5]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[3, 3, 8, 28]} /><Enamel lit={lit('gearbox')} /></mesh>
                {[-4.6, 3.6].map(z => <mesh key={z} position={[DRIVE.motor.x, DRIVE.motor.y, z]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[2.6, 3, 1.2, 28]} /><meshStandardMaterial color={lit('gearbox') ? HIGHLIGHT : '#1d1f1e'} metalness={0.4} roughness={0.5} /></mesh>)}
                <Bar a={[DRIVE.motor.x, DRIVE.motor.y, 4]} b={[DRIVE.motor.x, DRIVE.motor.y, DRIVE.z + 1.6]} r={0.25} seg={10}><Steel lit={lit('gearbox')} /></Bar>
                <ConePulley at={[DRIVE.motor.x, DRIVE.motor.y, DRIVE.z + 1.6]} angle={() => -paperAt(performance.now() / 1000) / C2.r * DRIVE.gear.r / DRIVE.pinion.r * DRIVE.cone / DRIVE.motor.r} lit={lit('gearbox')} />
                </Sub>
                <Sub n="Belt">
                {beltLines({ x: DRIVE.motor.x, y: DRIVE.motor.y, r: DRIVE.cone }, { x: DRIVE.pinion.x, y: DRIVE.y, r: DRIVE.cone }, DRIVE.z + 1.6).map(([a, b], i) => (
                    <Bar key={i} a={a} b={b} r={0.16} seg={6}><meshStandardMaterial color="#3b2a1a" roughness={0.8} /></Bar>
                ))}
                </Sub>
                {/* Speed lever on the beam */}
                <Sub n="Speed lever">
                <Bar a={[12, BEAM.y1, 2]} b={[13.5, BEAM.y1 + 5, 3.4]} r={0.3}><Steel lit={lit('gearbox')} /></Bar>
                <mesh position={[13.6, BEAM.y1 + 5.4, 3.5]}><sphereGeometry args={[0.75, 14, 10]} /><meshStandardMaterial color="#111" roughness={0.3} /></mesh>
                </Sub>
                {/* Switch box on the front apron: mains switch, pilot lamp and speed knob; its cable to the motor */}
                <Sub n="Switch box (switch, pilot lamp, speed knob)">
                <Box at={[28, TABLE_TOP - 9, BENCH.legZ + 3.3]} size={[11, 6, 1.6]}><meshStandardMaterial color={lit('gearbox') ? HIGHLIGHT : '#22201d'} roughness={0.5} /></Box>
                <Box at={[24.5, TABLE_TOP - 9, BENCH.legZ + 4.3]} size={[1, 1.8, 0.6]} rot={[0.3, 0, 0]}><Steel lit={lit('gearbox')} /></Box>
                <mesh position={[28, TABLE_TOP - 9, BENCH.legZ + 4.2]}><sphereGeometry args={[0.55, 12, 10]} /><meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.8} /></mesh>
                <mesh position={[31.5, TABLE_TOP - 9, BENCH.legZ + 4.3]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[1.2, 1.3, 1, 18]} /><meshStandardMaterial color="#111" roughness={0.35} /></mesh>
                </Sub>
                <Sub n="Mains cable">
                <Pipe pts={[[DRIVE.motor.x, DRIVE.motor.y - 2, -4], [DRIVE.motor.x + 3, 84, -8], [43.5, 78, -6], [43.5, 72, 12], [36, TABLE_TOP - 9, BENCH.legZ + 3.6], [33.5, TABLE_TOP - 9, BENCH.legZ + 3.6]]} r={0.28} seg={60}>
                    <meshStandardMaterial color="#1c1c1c" roughness={0.7} />
                </Pipe>
                </Sub>
            </group>

            {/* ================= The two cylinders and the paper ================= */}
            <group userData={{ part: 'large-cylinder' }}><Cylinder c={C2} lit={lit('large-cylinder')} spindleFrom={BEAM.y1} paper={paperAt} /></group>
            <group userData={{ part: 'small-cylinder' }}><Cylinder c={C1} lit={lit('small-cylinder')} spindleFrom={BED_TOP} paper={paperAt} /></group>
            <group userData={{ part: 'paper' }}>{live ? <LivePaper lit={lit('paper')} record={live.record} motion={live.motion} /> : <SmokedPaper lit={lit('paper')} />}</group>

            {/* ================= Sliding bed of the small cylinder, riding in the slot of the beam ================= */}
            <group userData={{ part: 'sliding-bed' }}>
                <Sub n="Bed">
                <Box at={[C1.x, (BEAM.y1 + BED_TOP) / 2, 0]} size={[14, BED_TOP - BEAM.y1, 2 * BEAM.z + 3]}><Enamel lit={lit('sliding-bed')} color="#24402f" /></Box>
                </Sub>
                <Sub n="Bearing plate of the small cylinder">
                <Box at={[C1.x, BED_TOP + 0.1, 0]} size={[8, 0.2, 8]}><Brass lit={lit('sliding-bed')} /></Box>
                </Sub>
                <Sub n="Rollers in the slot">
                {sides.map(s => [-4.5, 4.5].map(dx => (
                    <mesh key={`${s}${dx}`} position={[C1.x + dx, BEAM.y1 + 0.8, s * (BEAM.z + 1.55)]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.45, 0.45, 0.3, 6]} /><Steel lit={lit('sliding-bed')} /></mesh>
                )))}
                </Sub>
            </group>
            {/* Clamp: a T-handled screw on the front of the bed that locks it to the beam anywhere along the slot */}
            <group userData={{ part: 'clamp' }}>
                <Sub n="Screw">
                <Bar a={[C1.x, BEAM.y1 + 0.8, BEAM.z + 1.5]} b={[C1.x, BEAM.y1 + 0.8, BEAM.z + 4.4]} r={0.35}><Steel lit={lit('clamp')} /></Bar>
                </Sub>
                <Sub n="T-handle">
                <Bar a={[C1.x - 2.4, BEAM.y1 + 0.8, BEAM.z + 4.4]} b={[C1.x + 2.4, BEAM.y1 + 0.8, BEAM.z + 4.4]} r={0.3}><Brass lit={lit('clamp')} /></Bar>
                {[-2.6, 2.6].map(dx => <mesh key={dx} position={[C1.x + dx, BEAM.y1 + 0.8, BEAM.z + 4.4]}><sphereGeometry args={[0.5, 12, 10]} /><Brass lit={lit('clamp')} /></mesh>)}
                </Sub>
            </group>

            {/* ================= Mercury manometer on its stand ================= */}
            <group userData={{ part: 'manometer' }}>
                {/* Stand: a rod clamped to the end of the table, with two arms holding the U-tube */}
                <Sub n="Stand rod and clamp">
                <Bar a={[51.5, 58, 12]} b={[51.5, 108, 12]} r={0.5}><Steel lit={lit('manometer')} /></Bar>
                <Box at={[46.75, TABLE_TOP - 2, 12]} size={[9.5, 2.4, 2.4]}><Steel lit={lit('manometer')} /></Box>
                </Sub>
                <Sub n="Arms holding the U-tube">
                {[80, 101].map(y => <Bar key={y} a={[51.5, y, 12]} b={[(MAN.inner + MAN.outer) / 2, y, MAN.z - 0.6]} r={0.3}><Steel lit={lit('manometer')} /></Bar>)}
                </Sub>
                {/* Movable scale between the limbs: 0 at the zero level of the mercury, each mark 10 mmHg */}
                <Sub n="Movable scale">
                <Box at={[(MAN.inner + MAN.outer) / 2, MAN.zero + 6, MAN.z - 0.55]} size={[2.2, 15, 0.25]}><Paint lit={lit('manometer')} color="#fef9c3" /></Box>
                {Array.from({ length: 25 }, (_, i) => (
                    <Box key={i} at={[(MAN.inner + MAN.outer) / 2 + (i % 4 === 0 ? 0.25 : 0.45), MAN.zero + i * 0.5, MAN.z - 0.4]} size={[i % 4 === 0 ? 1.1 : 0.6, 0.06, 0.05]}>
                        <meshBasicMaterial color="#111827" />
                    </Box>
                ))}
                {[0, 4, 8, 12, 16, 20, 24].map(i => (
                    <Text key={i} font={LABEL_FONT} position={[(MAN.inner + MAN.outer) / 2 - 0.55, MAN.zero + i * 0.5, MAN.z - 0.38]} fontSize={0.42} color="#111827" anchorX="center" anchorY="middle">{String(i)}</Text>
                ))}
                </Sub>
            </group>
            <group userData={{ part: 'manometer', glass: true }}>
                <Sub n="Glass limb of the U-tube">
                {[MAN.inner, MAN.outer].map(x => (
                    <mesh key={x} position={[x, (MAN.bend + MAN.top) / 2, MAN.z]}><cylinderGeometry args={[0.45, 0.45, MAN.top - MAN.bend, 16, 1, true]} /><Glass lit={lit('manometer')} opacity={0.35} /></mesh>
                ))}
                </Sub>
                <Sub n="U-bend">
                <mesh position={[(MAN.inner + MAN.outer) / 2, MAN.bend, MAN.z]} rotation={[0, 0, Math.PI]}>
                    <torusGeometry args={[(MAN.outer - MAN.inner) / 2, 0.45, 12, 24, Math.PI]} /><Glass lit={lit('manometer')} opacity={0.35} />
                </mesh>
                </Sub>
                {/* Side opening (to the pressure bottle) and top opening (to the arterial cannula) of the outer limb */}
                <Sub n="Side opening to the pressure bottle">
                <Bar a={[MAN.outer, 99, MAN.z]} b={[MAN.outer + 1.6, 99, MAN.z]} r={0.25}><Glass lit={lit('manometer')} opacity={0.5} /></Bar>
                </Sub>
            </group>
            <ManometerLive litFloat={lit('float')} litPlumb={lit('plumb')} mmHg={mmHgAt} />

            {/* ================= Pressure bottle of 3.8% sodium citrate, and its rubber bulb pump ================= */}
            <group userData={{ part: 'pressure-bottle' }}>
                <group userData={{ part: 'pressure-bottle', glass: true }}>
                    <Sub n="Glass bottle">
                    <mesh position={[-22, 86, 16]}><cylinderGeometry args={[4.5, 4.5, 12, 28, 1, true]} /><Glass lit={lit('pressure-bottle')} opacity={0.3} /></mesh>
                    <mesh position={[-22, 93.5, 16]}><cylinderGeometry args={[1.7, 4.5, 3, 28, 1, true]} /><Glass lit={lit('pressure-bottle')} opacity={0.3} /></mesh>
                    <mesh position={[-22, 80.1, 16]}><cylinderGeometry args={[4.5, 4.5, 0.2, 28]} /><Glass lit={lit('pressure-bottle')} opacity={0.4} /></mesh>
                    <Bar a={[-17.6, 82, 16]} b={[-16, 82, 16]} r={0.55}><Glass lit={lit('pressure-bottle')} opacity={0.5} /></Bar>
                    <Bar a={[-22, 89, 16]} b={[-22, 99, 16]} r={0.25}><Glass lit={lit('pressure-bottle')} opacity={0.5} /></Bar>
                    </Sub>
                </group>
                <Sub n="3.8% sodium citrate">
                <mesh position={[-22, 85.2, 16]}><cylinderGeometry args={[4.25, 4.25, 10, 28]} /><meshStandardMaterial color={lit('pressure-bottle') ? HIGHLIGHT : '#a8d8f0'} transparent opacity={0.45} depthWrite={false} /></mesh>
                </Sub>
                <Sub n="Rubber stopper">
                <mesh position={[-22, 95.8, 16]}><cylinderGeometry args={[1.9, 1.6, 2, 18]} /><Paint lit={lit('pressure-bottle')} color="#7c4a2d" /></mesh>
                </Sub>
                {/* Rubber tube from the foot of the bottle to the side opening of the manometer, with its clamp */}
                <Sub n="Rubber tube to the manometer">
                <Pipe pts={[[-16, 82, 16], [-12, 80.7, 22], [0, 80.5, 25], [30, 80.5, 25.2], [45, 82, 23.5], [52, 92, 19], [MAN.outer + 1.6, 99, MAN.z]]} r={0.4} seg={80}>
                    <Paint lit={lit('pressure-bottle')} color="#7a3424" />
                </Pipe>
                </Sub>
                <Sub n="Clamp">
                <mesh ref={bottleClamp} position={[38, 81.2, 24.8]}><boxGeometry args={[2.2, 1.4, 1.6]} /><Paint lit={lit('pressure-bottle')} color="#94a3b8" rough={0.3} /></mesh>
                </Sub>
            </group>
            <group userData={{ part: 'pump-bulb' }}>
                <Sub n="Rubber tube to the bottle">
                <Pipe pts={[[-22, 99, 16], [-23.5, 101, 19], [-27, 97, 26], [-28, 88, 29.5], [-28, 77, 30], [-28, 73.5, 30]]} r={0.35}>
                    <Paint lit={lit('pump-bulb')} color="#1f2937" />
                </Pipe>
                </Sub>
                <Sub n="Valve">
                <mesh position={[-28, 72.6, 30]}><cylinderGeometry args={[0.6, 0.6, 1.8, 14]} /><Steel lit={lit('pump-bulb')} /></mesh>
                <mesh position={[-27.2, 72.4, 30]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.35, 0.35, 1.2, 10]} /><Steel lit={lit('pump-bulb')} /></mesh>
                </Sub>
                <Sub n="Rubber bulb">
                <mesh ref={bulb} position={[-28, 66.5, 30]} scale={[1, 1.6, 1]}><sphereGeometry args={[3, 24, 18]} /><Paint lit={lit('pump-bulb')} color="#1c1917" rough={0.7} /></mesh>
                </Sub>
                <Sub n="Inlet valve">
                <Bar a={[-28, 61.8, 30]} b={[-28, 60, 30]} r={0.4}><Paint lit={lit('pump-bulb')} color="#1c1917" /></Bar>
                </Sub>
            </group>

            {/* ================= Pressure rubber tube, manometer to arterial cannula ================= */}
            <group userData={{ part: 'pressure-tube' }}>
                <Sub n="Joint at the manometer">
                <Bar a={[MAN.outer, MAN.top - 0.5, MAN.z]} b={[MAN.outer, MAN.top + 1.5, MAN.z]} r={0.5}><Paint lit={lit('pressure-tube')} color="#7a3424" /></Bar>
                </Sub>
                <Shown when={noAnimal}>
                    <Sub n="Rubber tube to the arterial cannula">
                    <Pipe pts={[[MAN.outer, MAN.top + 1.4, MAN.z], [MAN.outer + 1.5, MAN.top + 3, MAN.z + 1], [58, 107, 20], [70, 107, 21], [80, OT.top + 2, 21], [86, OT.top + 0.9, 20.5], [90.4, OT.top + 1.35, 20]]} r={0.5} seg={80}>
                        <Paint lit={lit('pressure-tube')} color="#7a3424" />
                    </Pipe>
                    </Sub>
                    {/* Clamp on the tube near the cannula, removed to let the artery reach the manometer */}
                    <Sub n="Clamp">
                    <mesh ref={arteryClamp} position={[87.5, OT.top + 1.6, 20.6]}><boxGeometry args={[1.6, 1.4, 2.2]} /><Paint lit={lit('pressure-tube')} color="#94a3b8" rough={0.3} /></mesh>
                    </Sub>
                </Shown>
                <Shown when={animalNow}>
                    <Sub n="Rubber tube to the arterial cannula">
                    <Pipe pts={[[MAN.outer, MAN.top + 1.4, MAN.z], [MAN.outer + 1.5, MAN.top + 3, MAN.z + 1], [58, 108, 20], [72, 114, 23], [86, 118, 25.3], [97, 116.2, 24.6], W(artLimb)]} r={0.5} seg={80}>
                        <Paint lit={lit('pressure-tube')} color="#7a3424" />
                    </Pipe>
                    </Sub>
                    <Sub n="Clamp">
                    <mesh ref={arteryClampDog} position={W([88.5, 92.45, 24.5])} rotation={[0, -0.1, 0]} visible={!live}><boxGeometry args={[1.6, 1.4, 2.2]} /><Paint lit={lit('pressure-tube')} color="#94a3b8" rough={0.3} /></mesh>
                    </Sub>
                </Shown>
            </group>

            {/* ================= Marey's tambour, and its tube to the tracheal cannula ================= */}
            <group userData={{ part: 'tambour' }}>
                <Tambour lit={lit('tambour')} resp={respNow} align={alignNow} />
                {/* Before the animal is on the table, the tubing stays on the tambour's nozzle as the tambour is slid
                    along the paper to line up the writing points */}
                <AlongPaper dx={() => PEN_OFFSET.tambour * (1 - alignNow())}>
                <Shown when={noAnimal}>
                    <Sub n="Rubber tubing to the tracheal cannula">
                    <Pipe pts={[...TAMB_START, [-3.5, 112, 23.5], [8, 100, 27], [16, 95, 26.5], [28, 86, 27.5], [50, 90, 27], [66, 97, 22], [75, OT.top + 2.5, 16], [85, OT.top + 0.7, 13], [150, OT.top + 0.7, 11], [186, OT.top + 0.7, 11]]} r={0.38} seg={120}>
                        <Paint lit={lit('tambour')} color="#1f1f1f" />
                    </Pipe>
                    </Sub>
                </Shown>
                </AlongPaper>
                {/* Along the back of the table and up to the Y-piece in the dog's neck */}
                <Shown when={animalNow}>
                    <Sub n="Rubber tubing to the tracheal cannula">
                    <Pipe pts={[...TAMB_START, [-3.5, 112, 23.5], [8, 100, 27], [16, 95, 26.5], [28, 86, 27.5], [50, 90, 27], [64, 96, 16], [74, OT.top + 3, 4], [84, OT.top + 0.75, -3.5], [110, OT.top + 0.75, -3.5], [148, OT.top + 0.75, -3.5], W([145, 86, -2]), W([150, 94, 6]), W([153, 96.8, 13]), W([Y_TAMB[0] - 0.8, Y_TAMB[1] + 0.4, DOG_Z]), W(Y_TAMB)]} r={0.38} seg={180}>
                        <Paint lit={lit('tambour')} color="#1f1f1f" />
                    </Pipe>
                    </Sub>
                </Shown>
            </group>

            {/* ================= Time marker and signal marker, on one stand, and the signal key ================= */}
            <group userData={{ part: 'markers' }}>
                <Sub n="Stand">
                <mesh position={[MARKER_STAND[0], TABLE_TOP + 0.4, MARKER_STAND[1]]}><cylinderGeometry args={[2, 2.2, 0.8, 20]} /><Paint lit={lit('markers')} color="#374151" /></mesh>
                <Bar a={[MARKER_STAND[0], TABLE_TOP, MARKER_STAND[1]]} b={[MARKER_STAND[0], TIME_Y + 2, MARKER_STAND[1]]} r={0.35}><Steel lit={lit('markers')} /></Bar>
                </Sub>
                <Sub n="Time marker (a mark every 5 s)">
                <Marker lit={lit('markers')} y={TIME_Y} dx={PEN_OFFSET.time} down={timeNow} align={alignNow} color="#1e3a8a" />
                </Sub>
                <Sub n="Signal marker">
                <Marker lit={lit('markers')} y={SIG_Y} dx={PEN_OFFSET.signal} down={signalNow} align={alignNow} color="#7c2d12" />
                </Sub>
                {/* Signal key on the table, wired to the signal marker */}
                <Sub n="Signal key">
                <Box at={[-3, TABLE_TOP + 0.5, 12]} size={[5, 1, 3]}><Paint lit={lit('markers')} color="#1f2937" /></Box>
                <Box at={[-3, TABLE_TOP + 1.4, 12]} size={[4, 0.35, 0.8]} rot={[0, 0, 0.08]}><Steel lit={lit('markers')} /></Box>
                <mesh position={[-4.6, TABLE_TOP + 1.75, 12]}><cylinderGeometry args={[0.6, 0.6, 0.5, 14]} /><Paint lit={lit('markers')} color="#111827" /></mesh>
                </Sub>
                <Sub n="Wire from the key">
                <Pipe pts={[[-0.5, TABLE_TOP + 0.6, 12], [4, TABLE_TOP + 1, 15], [10, 92, 19], [MARKER_STAND[0], SIG_Y - 1, MARKER_STAND[1] - 0.5]]} r={0.12}>
                    <Paint lit={lit('markers')} color="#b91c1c" />
                </Pipe>
                </Sub>
            </group>

            {/* ================= Abscissograph ================= */}
            <group userData={{ part: 'abscissograph' }}>
                <Sub n="Stand">
                <mesh position={[ABS_X, TABLE_TOP + 0.4, 22]}><cylinderGeometry args={[2.2, 2.4, 0.8, 20]} /><Paint lit={lit('abscissograph')} color="#374151" /></mesh>
                <Bar a={[ABS_X, TABLE_TOP, 22]} b={[ABS_X, 118, 22]} r={0.4}><Steel lit={lit('abscissograph')} /></Bar>
                <Box at={[ABS_X, 115, 22]} size={[1.4, 1.6, 1.4]}><Steel lit={lit('abscissograph')} /></Box>
                </Sub>
                {/* Stem, and the calibrated scale that carries the writing points */}
                <Sub n="Stem">
                <Bar a={[ABS_X, 115, ABS_Z + 2.1]} b={[ABS_X, 115, 22]} r={0.3}><Paint lit={lit('abscissograph')} color="#475569" /></Bar>
                </Sub>
                <Sub n="Calibrated scale">
                <Box at={[ABS_X, 115, ABS_Z + 1.9]} size={[1.3, 25, 0.5]}><Paint lit={lit('abscissograph')} color="#c3c8cd" /></Box>
                </Sub>
                <Sub n="Writing point">
                {[106, 108.5, 111, 113.5, 116, 118.5, 121, 123.5].map(y => {
                    const touching = ABS_LINES.includes(y);
                    return (
                        <group key={y}>
                            <Box at={[ABS_X, y, ABS_Z + 2.4]} size={[1.0, 0.7, 0.6]}><Paint lit={lit('abscissograph')} color="#b08d57" rough={0.3} /></Box>
                            <mesh position={[ABS_X + 0.75, y, ABS_Z + 2.4]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.22, 0.22, 0.5, 10]} /><Steel lit={lit('abscissograph')} /></mesh>
                            <Bar a={[ABS_X, y, ABS_Z + 1.6]} b={[ABS_X, y, ABS_Z + (touching ? 0.06 : 0.8)]} r={0.05} seg={6}><Paint lit={lit('abscissograph')} color="#f59e0b" /></Bar>
                        </group>
                    );
                })}
                </Sub>
            </group>

            {/* ================= Respiratory pump (respirator) ================= */}
            <Respirator lit={lit('respirator')} litTidal={lit('tidal')} phase={respPhaseNow} tidal={tidalNow} />
            {/* The pump's outlet tube to the head end of the operating table, its short inlet tube, and the mains cable */}
            <group userData={{ part: 'respirator' }}>
                <Sub n="Outlet tube to the trachea">
                <Shown when={noAnimal}>
                    <Pipe pts={[[RX - 39.6, 47, RZ + 1], [RX - 45, 43, RZ + 3], [RX - 48, 24, RZ + 9], [RX - 40, 2, RZ + 20], [0, 1, 104], [100, 1, 100], [170, 1, 80], [212, 4, 52], [212, 60, 30], [209, 106, 20], [198, OT.top + 0.9, 16]]} r={0.55} seg={140}>
                        <meshStandardMaterial color="#1c1c1c" roughness={0.75} />
                    </Pipe>
                </Shown>
                </Sub>
                {/* Round the head end of the table to the Y-piece in the dog's neck */}
                <Sub n="Outlet tube to the trachea">
                <Shown when={animalNow}>
                    <Pipe pts={[[RX - 39.6, 47, RZ + 1], [RX - 45, 43, RZ + 3], [RX - 48, 24, RZ + 9], [RX - 40, 2, RZ + 20], [0, 1, 104], [100, 1, 100], [170, 1, 80], [212, 4, 52], [212, 60, 34], [210, 112, 30], [200, 124, 22], [186, 123, 16], W([Y_RESP[0] + 0.8, Y_RESP[1] + 0.4, DOG_Z]), W(Y_RESP)]} r={0.55} seg={180}>
                        <meshStandardMaterial color="#1c1c1c" roughness={0.75} />
                    </Pipe>
                </Shown>
                </Sub>
                <Sub n="Inlet tube">
                <Pipe pts={[[RX - 39.6, 42, RZ - 3], [RX - 43, 37, RZ - 5], [RX - 44, 22, RZ - 7], [RX - 43, 15, RZ - 8]]} r={0.5}>
                    <meshStandardMaterial color="#1c1c1c" roughness={0.75} />
                </Pipe>
                </Sub>
                <Sub n="Mains cable">
                <Pipe pts={[[RX + 10, 25, RZ + 9.4], [RX + 12, 20, RZ + 14], [RX + 16, 1, RZ + 22], [20, 1, 60], [31, 1, 36], [32, 20, 32], [30, 60, 30.6], [28, TABLE_TOP - 12, 30.2]]} r={0.3} seg={80}>
                    <meshStandardMaterial color="#2a2a2a" roughness={0.7} />
                </Pipe>
                </Sub>
            </group>

            {/* ================= Brodie operating table =================
                The standard Brodie design, as made by Indian laboratory suppliers: a top 51" x 18" (130 x 46 cm),
                40" (102 cm) high, with cleats all round; a metal hot plate 24" x 12" in the top, warmed by two electric
                bulbs in a chamber beneath it and worked by switches at the end; a removable head piece 11" x 9"; two
                stainless upright rods sliding in slots; the dog holder on its upright; shelves below, wheels at one end
                and a handle at the other. Grey enamelled steel. */}
            <group userData={{ part: 'operating-table' }}>
                <Sub n="Top">
                <Box at={[(OT.x0 + OT.x1) / 2, OT.top - 0.25, (OT.z0 + OT.z1) / 2]} size={[OT.x1 - OT.x0, 1.2, OT.z1 - OT.z0]}><TableMat lit={lit('operating-table')} /></Box>
                </Sub>
                {/* Hot plate, flush with the top, and the removable head piece at the head end */}
                <Sub n="Hot plate (warmed by two bulbs)">
                <Box at={[140, OT.top + 0.37, 15]} size={[61, 0.04, 30.5]}><meshStandardMaterial color={lit('operating-table') ? HIGHLIGHT : '#b9bec2'} metalness={0.75} roughness={0.35} /></Box>
                {[110.5, 169.5].map(x => [0.8, 29.2].map(z => (
                    <mesh key={`${x}${z}`} position={[x, OT.top + 0.4, z]}><cylinderGeometry args={[0.3, 0.3, 0.08, 10]} /><Steel lit={lit('operating-table')} /></mesh>
                )))}
                </Sub>
                <Sub n="Removable head piece">
                {[OT.x1 - 28, OT.x1 - 0.1].map(x => <Box key={`hp${x}`} at={[x, OT.top + 0.37, 15]} size={[0.15, 0.04, 23]}><meshStandardMaterial color="#3d4246" /></Box>)}
                {[15 - 11.5, 15 + 11.5].map(z => <Box key={`hz${z}`} at={[OT.x1 - 14, OT.top + 0.37, z]} size={[28, 0.04, 0.15]}><meshStandardMaterial color="#3d4246" /></Box>)}
                </Sub>
                {/* Slots along the far edge, for the upright rods */}
                <Sub n="Slot for the upright rods">
                <Box at={[140, OT.top + 0.37, OT.z0 + 1.6]} size={[100, 0.04, 0.9]}><meshStandardMaterial color="#25292c" /></Box>
                </Sub>
                {/* Deep apron all round, with the cleats along it */}
                <Sub n="Apron">
                {sides.map(s => <Box key={`k${s}`} at={[(OT.x0 + OT.x1) / 2, OT.top - 5, s > 0 ? OT.z1 - 0.25 : OT.z0 + 0.25]} size={[OT.x1 - OT.x0, 8.6, 0.5]}><TableMat lit={lit('operating-table')} /></Box>)}
                {[OT.x0 + 0.25, OT.x1 - 0.25].map(x => <Box key={`kx${x}`} at={[x, OT.top - 5, (OT.z0 + OT.z1) / 2]} size={[0.5, 8.6, OT.z1 - OT.z0]}><TableMat lit={lit('operating-table')} /></Box>)}
                </Sub>
                <Sub n="Cleats for tying the animal">
                {OT_CLEATS.map(x => sides.map(s => {
                    const z = s > 0 ? OT.z1 + 0.6 : OT.z0 - 0.6;
                    return (
                        <group key={`${x}${s}`} position={[x, OT.top - 2.2, z]}>
                            <Box at={[0, 0, 0]} size={[1.4, 1.6, 1.2]}><Steel lit={lit('operating-table')} /></Box>
                            <Box at={[0, 0, s * 0.8]} size={[4.4, 0.7, 0.7]}><Steel lit={lit('operating-table')} /></Box>
                        </group>
                    );
                }))}
                </Sub>
                <Sub n="Cleats for tying the animal">
                {[OT.z0 + 8, OT.z1 - 8].map(z => [OT.x0 - 0.6, OT.x1 + 0.6].map(x => (
                    <group key={`ce${x}${z}`} position={[x, OT.top - 2.2, z]}>
                        <Box at={[0, 0, 0]} size={[1.2, 1.6, 1.4]}><Steel lit={lit('operating-table')} /></Box>
                        <Box at={[x < 140 ? -0.8 : 0.8, 0, 0]} size={[0.7, 0.7, 4.4]}><Steel lit={lit('operating-table')} /></Box>
                    </group>
                )))}
                </Sub>
                {/* Switch box for the hot plate's bulbs on the head end, with its pilot lamp, as in the photographs */}
                <Sub n="Switch box for the hot plate">
                <Box at={[OT.x1 + 0.5, OT.top - 4.6, 28]} size={[0.8, 6, 9]}><meshStandardMaterial color={lit('operating-table') ? HIGHLIGHT : '#d8d4c8'} roughness={0.6} /></Box>
                {[25.5, 28.5].map(z => <Box key={`sw${z}`} at={[OT.x1 + 1.05, OT.top - 4.2, z]} size={[0.4, 1.4, 0.7]} rot={[0, 0, -0.3]}><meshStandardMaterial color="#1c1c1c" /></Box>)}
                <mesh position={[OT.x1 + 1, OT.top - 4.2, 31]}><sphereGeometry args={[0.45, 12, 10]} /><meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.7} /></mesh>
                </Sub>
                {/* Square tubular legs: castors at the head (switch) end, rubber feet at the foot end */}
                <Sub n="Legs and castors">
                {[OT.x0 + 3, OT.x1 - 3].map(x => [OT.z0 + 3, OT.z1 - 3].map(z => {
                    const castor = x > 140, foot = castor ? 8 : 1.6;
                    return (
                        <React.Fragment key={`${x}${z}`}>
                            <Box at={[x, (OT.top - 9.3 + foot) / 2, z]} size={[4, OT.top - 9.3 - foot, 4]}><TableMat lit={lit('operating-table')} /></Box>
                            {castor ? (
                                <group position={[x, 0, z]}>
                                    <Box at={[0, 7.6, 0]} size={[4.4, 0.8, 4.4]}><Steel lit={lit('operating-table')} /></Box>
                                    {[-1, 1].map(f => <Box key={f} at={[0, 5.4, f * 1.3]} size={[1.6, 4, 0.4]}><Steel lit={lit('operating-table')} /></Box>)}
                                    <mesh position={[0, 3.6, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[3.6, 3.6, 2, 24]} /><meshStandardMaterial color="#1c1c1c" roughness={0.8} /></mesh>
                                </group>
                            ) : (
                                <mesh position={[x, 0.8, z]}><cylinderGeometry args={[2.4, 2.6, 1.6, 16]} /><meshStandardMaterial color="#1c1c1c" roughness={0.85} /></mesh>
                            )}
                        </React.Fragment>
                    );
                }))}
                </Sub>
                {/* Rails, and two shelves below: a wooden board divided by a partition, and a shelf under the head end */}
                <Sub n="Shelves">
                {sides.map(s => <Box key={`rl${s}`} at={[(OT.x0 + OT.x1) / 2, 24, s > 0 ? OT.z1 - 3 : OT.z0 + 3]} size={[OT.x1 - OT.x0 - 6, 2.4, 1.6]}><TableMat lit={lit('operating-table')} /></Box>)}
                <Box at={[(OT.x0 + OT.x1) / 2, 25.6, 15]} size={[OT.x1 - OT.x0 - 8, 1.6, OT.z1 - OT.z0 - 6]}><meshStandardMaterial color={lit('operating-table') ? HIGHLIGHT : '#c9a27a'} roughness={0.7} /></Box>
                {sides.map(s => <Box key={`ed${s}`} at={[(OT.x0 + OT.x1) / 2, 25.6, s > 0 ? OT.z1 - 3 : OT.z0 + 3]} size={[OT.x1 - OT.x0 - 8, 1.7, 0.3]}><meshStandardMaterial color="#8a2f1f" roughness={0.6} /></Box>)}
                <Box at={[140, 31, 15]} size={[0.6, 9.2, OT.z1 - OT.z0 - 6.4]}><meshStandardMaterial color={lit('operating-table') ? HIGHLIGHT : '#c9a27a'} roughness={0.7} /></Box>
                <Box at={[OT.x1 - 25, OT.top - 26, 15]} size={[40, 0.8, OT.z1 - OT.z0 - 6]}><TableMat lit={lit('operating-table')} /></Box>
                </Sub>
                {/* Handle at the foot end */}
                <Sub n="Handle">
                {[7, 23].map(z => <Bar key={`hd${z}`} a={[OT.x0, OT.top - 6, z]} b={[OT.x0 - 4, OT.top - 6, z]} r={0.4}><Steel lit={lit('operating-table')} /></Bar>)}
                <Bar a={[OT.x0 - 4, OT.top - 6, 7]} b={[OT.x0 - 4, OT.top - 6, 23]} r={0.55}><Steel lit={lit('operating-table')} /></Bar>
                </Sub>
            </group>
            {/* Two stainless upright rods, each on a block sliding in the slot along the far edge */}
            <group userData={{ part: 'uprights' }}>
                {[118, 162].map(x => (
                    <React.Fragment key={x}>
                        <Sub n="Sliding block">
                        <Box at={[x, OT.top + 0.9, OT.z0 + 1.6]} size={[3, 1.6, 2.2]}><Steel lit={lit('uprights')} /></Box>
                        </Sub>
                        <Sub n="Upright rod">
                        <Bar a={[x, OT.top + 1.6, OT.z0 + 1.6]} b={[x, OT.top + 46, OT.z0 + 1.6]} r={0.6}><Steel lit={lit('uprights')} /></Bar>
                        </Sub>
                        <Sub n="Locking screw">
                        <Bar a={[x, OT.top + 1.6, OT.z0 + 0.4]} b={[x, OT.top + 1.6, OT.z0 - 1]} r={0.25}><Steel lit={lit('uprights')} /></Bar>
                        <mesh position={[x, OT.top + 1.6, OT.z0 - 1.3]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.6, 0.6, 0.5, 12]} /><Brass lit={lit('uprights')} /></mesh>
                        </Sub>
                    </React.Fragment>
                ))}
            </group>
            {/* Dog holder, as in the makers' photographs: an upright rod at the corner of the head end, a clamp on it
                with a knob screw holding a horizontal rod that runs in over the dog's head, and at the end of that rod
                a stem down to the ring. The muzzle goes through the ring, and the screw on the ring presses on the
                jaw; the jaws are tied with string, the tongue pulled out. */}
            <group userData={{ part: 'holder' }}>
                <Sub n="Upright">
                <Box at={[HOLDER.x, OT.top + 1, HOLDER.z]} size={[3.4, 1.6, 3.4]}><Steel lit={lit('holder')} /></Box>
                <Bar a={[HOLDER.x, OT.top + 1.6, HOLDER.z]} b={[HOLDER.x, OT.top + 32, HOLDER.z]} r={0.6}><Steel lit={lit('holder')} /></Bar>
                </Sub>
                <Sub n="Clamp">
                <mesh position={[HOLDER.x, HOLDER_Y, HOLDER.z]}><cylinderGeometry args={[1.1, 1.1, 2.4, 20]} /><Steel lit={lit('holder')} /></mesh>
                </Sub>
                <Sub n="Knob screw">
                <Bar a={[HOLDER.x, HOLDER_Y, HOLDER.z]} b={[HOLDER.x + 2.6, HOLDER_Y, HOLDER.z - 1.2]} r={0.22}><Steel lit={lit('holder')} /></Bar>
                <mesh position={[HOLDER.x + 2.9, HOLDER_Y, HOLDER.z - 1.35]}><sphereGeometry args={[0.85, 16, 12]} /><meshStandardMaterial color={lit('holder') ? HIGHLIGHT : '#e8e4da'} roughness={0.5} /></mesh>
                </Sub>
                <Sub n="Horizontal rod">
                <Bar a={[HOLDER.x, HOLDER_Y, HOLDER.z]} b={W([RING.x, HOLDER_Y - DOG_OFF[1], DOG_Z])} r={0.45}><Steel lit={lit('holder')} /></Bar>
                </Sub>
                <Sub n="Joint">
                <mesh position={W([RING.x, HOLDER_Y - DOG_OFF[1], DOG_Z])}><sphereGeometry args={[0.8, 16, 12]} /><Steel lit={lit('holder')} /></mesh>
                </Sub>
                {/* Stem, ring and the screw that presses on the jaw, in the dog's frame */}
                <group position={DOG_OFF}>
                    <Sub n="Stem">
                    <Bar a={[RING.x, HOLDER_Y - DOG_OFF[1], DOG_Z]} b={[RING.x, RING.y + RING.r + 0.2, DOG_Z]} r={0.38}><Steel lit={lit('holder')} /></Bar>
                    </Sub>
                    <Sub n="Ring round the muzzle">
                    <mesh position={[RING.x, RING.y, DOG_Z]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[RING.r, 0.33, 12, 40]} /><Steel lit={lit('holder')} /></mesh>
                    </Sub>
                    <Sub n="Screw pressing on the jaw">
                    <Box at={[RING.x + 0.9, RING.y + RING.r, DOG_Z]} size={[1.3, 0.9, 1.3]}><Steel lit={lit('holder')} /></Box>
                    <Bar a={[RING.x + 0.9, RING.y + RING.r + 1.8, DOG_Z]} b={[RING.x + 0.9, RING.jaw + 0.15, DOG_Z]} r={0.18}><Steel lit={lit('holder')} /></Bar>
                    <mesh position={[RING.x + 0.9, RING.jaw + 0.1, DOG_Z]}><cylinderGeometry args={[0.5, 0.5, 0.18, 14]} /><Steel lit={lit('holder')} /></mesh>
                    <Bar a={[RING.x + 0.9, RING.y + RING.r + 1.8, DOG_Z - 1.3]} b={[RING.x + 0.9, RING.y + RING.r + 1.8, DOG_Z + 1.3]} r={0.18}><Steel lit={lit('holder')} /></Bar>
                    </Sub>
                </group>
            </group>

            {/* ================= The dog, and what is joined to it, set on the table ================= */}
            <group position={DOG_OFF}>
                <Shown when={animalNow}>
                    <group userData={{ part: 'animal' }}><Dog lit={lit('animal')} resp={respNow} /></group>
                    <TrachealCannula lit={lit('tracheal-cannula')} />
                    {/* The string that ties the jaws, behind the ring, its ends tied to the ring */}
                    <group userData={{ part: 'holder' }}>
                        <Sub n="String tying the jaws">
                        <mesh position={[RING.x - 1.3, RING.y, DOG_Z]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[3.2, 0.09, 6, 36]} /><meshStandardMaterial color="#e7dcc3" roughness={0.9} /></mesh>
                        {[-1, 1].map(s => (
                            <Bar key={s} a={[RING.x - 1.3, RING.y + 0.6, DOG_Z + s * 3.1]} b={[RING.x, RING.y + 1.2, DOG_Z + s * (RING.r - 0.4)]} r={0.08}><meshStandardMaterial color="#e7dcc3" roughness={0.9} /></Bar>
                        ))}
                        </Sub>
                    </group>
                    {/* In the femoral artery and vein, their nozzles towards the heart under the gauze in the groin */}
                    <group position={art}><ArterialCannula lit={lit('arterial-cannula')} junction={junctionNow} /></group>
                    <group position={ven}><VenousCannula lit={lit('venous-cannula')} /></group>
                    {/* A short rubber tube on the venous cannula, closed by a pinch clip, to inject drugs and saline */}
                    <group userData={{ part: 'venous-cannula' }}>
                        <Sub n="Rubber tube for injections">
                        <Pipe pts={[[ven[0] - 3.2, ven[1], ven[2]], [ven[0] - 5.6, ven[1] - 0.3, ven[2] - 0.8], [ven[0] - 8.2, ven[1] - 1.6, ven[2] - 1.8]]} r={0.38} seg={20}>
                            <Paint lit={lit('venous-cannula')} color="#7a3424" />
                        </Pipe>
                        </Sub>
                        <Sub n="Pinch clip">
                        <Box at={[ven[0] - 6.6, ven[1] - 0.7, ven[2] - 1.2]} size={[0.8, 1.6, 1.4]} rot={[0, 0.3, 0]}><Steel lit={lit('venous-cannula')} /></Box>
                        </Sub>
                    </group>
                </Shown>
            </group>

            {/* Instrument tray on its upright at the far corner of the foot end, over the end of the table */}
            <group userData={{ part: 'tray' }}>
                <Sub n="Upright and swivel arm">
                <Box at={[TRAY.upX, OT.top - 2, OT.z0 - 1.6]} size={[3, 3, 1.8]}><Steel lit={lit('tray')} /></Box>
                <Bar a={[TRAY.upX, OT.top - 3, OT.z0 - 1.6]} b={[TRAY.upX, TRAY.y + 0.6, OT.z0 - 1.6]} r={0.55}><Steel lit={lit('tray')} /></Bar>
                <mesh position={[TRAY.upX, TRAY.y - 0.8, OT.z0 - 1.6]}><cylinderGeometry args={[1, 1, 2, 14]} /><Steel lit={lit('tray')} /></mesh>
                <Bar a={[TRAY.upX, TRAY.y - 0.8, OT.z0 - 1.6]} b={[TRAY.x, TRAY.y - 0.8, TRAY.z - 6]} r={0.45}><Steel lit={lit('tray')} /></Bar>
                </Sub>
                <Sub n="Tray">
                <group position={[TRAY.x, TRAY.y, TRAY.z]}>
                    <Box at={[0, 0, 0]} size={[18, 0.3, 12]}><Steel lit={lit('tray')} /></Box>
                    {sides.map(s => <Box key={`x${s}`} at={[s * 9, 0.8, 0]} size={[0.3, 1.6, 12]} rot={[0, 0, s * 0.3]}><Steel lit={lit('tray')} /></Box>)}
                    {sides.map(s => <Box key={`z${s}`} at={[0, 0.8, s * 6]} size={[18, 1.6, 0.3]} rot={[-s * 0.3, 0, 0]}><Steel lit={lit('tray')} /></Box>)}
                </group>
                </Sub>
            </group>

            {/* ================= Cannulas, before the animal is on the table ================= */}
            <Shown when={noAnimal}>
                <group position={[95, OT.top + 1.35, 20]}><ArterialCannula lit={lit('arterial-cannula')} junction={junctionNow} /></group>
                <group position={[TRAY.x, TRAY.y + 1.5, TRAY.z]} rotation={[0, 0.4, 0]}><VenousCannula lit={lit('venous-cannula')} /></group>
            </Shown>
        </group>
    );
});
