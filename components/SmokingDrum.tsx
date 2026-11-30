import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Text } from '@react-three/drei';
import { ArrowLeft, Sun, Moon, Loader2, CheckCircle2, XCircle, Play, RotateCw, RefreshCw, Info, Flame, Square } from 'lucide-react';
import { LabEnvironment } from './LabEnvironment';
import { ZoomToPoint } from './ZoomToPoint';
import { AutoBatch } from './AutoBatch';
import { FitCamera, StepList, smooth, seg, hoverProps, type Choice, type View, type Hover } from './perfusionShared';
import { KymographModel, useKymograph, KYMO_DRUM } from './Kymograph';
import { LABEL_FONT_BOLD } from './labelFonts';

// Smoking the kymograph drum, and fixing the record afterwards, as in GK Pal p. 441 (smoking stand, Fig. 58.16,
// p. 442), CL Ghai pp. 313–314, AK Jain p. 70 and Rashmi Ramanathan p. 238. White glazed paper is pasted tightly
// on the drum; the drum goes on the horizontal arm of the smoking stand and is turned by hand over a burner whose
// flame is made intensely black by passing coal gas through benzene or kerosene in its handle, until a thin, even
// black layer of soot covers it; the paper burns if it is loose or if the flame plays on a drum that is not turning.
// The drum then goes back on the kymograph, locked with its latch. After a record is taken, it is labelled, the
// paper is cut at the joint and passed once, graph side up, through 2 % shellac or resin in methylated spirit, and
// hung up to dry. The stand and burner follow Pal's figure and Abron Exports' photographs of their smoking burner
// and drum stand. Our own reading: the look of the flame and smoke, how fast the soot builds up and how long a
// still drum takes to scorch. Units are centimetres, y up, the bench top at y = 0.

const { r: R, h: H, paperR: PR, yLow: KYMO_Y_LOW } = KYMO_DRUM;
const L = 2 * Math.PI * PR;                  // length of the sheet round the drum
const DARK_BG = '#2F3E46', LIGHT_BG = '#CBD5E1';
const HIGHLIGHT = '#3b82f6';

// Where things stand
const ARM_Y = 27;                            // the smoking stand's horizontal arm (the drum's axis)
const ROD_X = -19;                           // its upright rod
const BURNER_Y = 10;                         // axis of the tube burner
const KX = 52;                               // the kymograph
const TRAY: [number, number, number] = [-56, 0, 14];
const LINE = { x0: -82, x1: -30, z: -22, y: 50 };
const BENCH_PASTE: [number, number, number] = [27, 0.6 + H / 2, 28];    // the drum standing on the bench to paste
type Pose = { pos: THREE.Vector3; tilt: number };                       // tilt: 0 axis up, -π/2 axis along x
const POSE = {
    bench: { pos: new THREE.Vector3(...BENCH_PASTE), tilt: 0 },
    stand: { pos: new THREE.Vector3(0, ARM_Y, 0), tilt: -Math.PI / 2 },
};

// --- The paper, as a canvas: 1024 px round the drum ---
const TW = 1024, TH = Math.round(TW * H / L);
const NA = 256;                               // bins of soot round the drum
const SEAM = Math.round(1.2 / L * TW);        // the glued overlap
const dark = (s: number) => 1 - Math.exp(-2.3 * s);
const DONE_AT = 0.85;                         // darkness every bin must reach
const SIGMA = 0.2, RATE = 1.85;               // width of the flame's touch (rad), soot laid down per second at its middle
const TURN = 2.2;                             // rad/s when turned with the button: about two turns (6 s) blacken the paper
const HEAT_LOSS = 1.0, SCORCH = 0.95;         // a still drum scorches in about 3 s

const grainCanvas = (() => {
    let c: HTMLCanvasElement | null = null;
    return () => {
        if (c) return c;
        c = document.createElement('canvas'); c.width = TW; c.height = TH;
        const g = c.getContext('2d')!;
        for (let i = 0; i < 160; i++) {
            const x = Math.random() * TW, y = Math.random() * TH, r = 6 + Math.random() * 40;
            const grd = g.createRadialGradient(x, y, 0, x, y, r);
            const shade = Math.random() < 0.5 ? '42,38,32' : '0,0,0';
            grd.addColorStop(0, `rgba(${shade},${0.12 + Math.random() * 0.12})`); grd.addColorStop(1, `rgba(${shade},0)`);
            g.fillStyle = grd; g.fillRect(x - r, y - r, 2 * r, 2 * r);
        }
        for (let i = 0; i < 7000; i++) {
            g.fillStyle = Math.random() < 0.5 ? 'rgba(52,48,40,0.3)' : 'rgba(0,0,0,0.5)';
            g.fillRect(Math.random() * TW, Math.random() * TH, 1.3, 1.3);
        }
        return c;
    };
})();

// The record scratched in the soot by an experiment (simple muscle twitches over a time trace), and its label
const traceCanvas = (() => {
    let c: HTMLCanvasElement | null = null;
    return () => {
        if (c) return c;
        c = document.createElement('canvas'); c.width = TW; c.height = TH;
        const g = c.getContext('2d')!;
        g.strokeStyle = 'rgba(245,243,236,0.95)'; g.lineWidth = 2; g.lineJoin = 'round';
        const base = TH * 0.6, time = TH * 0.84;
        g.beginPath();
        g.moveTo(SEAM + 12, base);
        for (let x0 = SEAM + 60; x0 < TW - 120; x0 += 150) {
            g.lineTo(x0, base);
            for (let i = 0; i <= 50; i++) {
                const t = i / 50, rise = t < 0.25 ? Math.sin((t / 0.25) * Math.PI / 2) : Math.exp(-(t - 0.25) * 4.5);
                g.lineTo(x0 + 3 + t * 56, base - 70 * rise);
            }
        }
        g.lineTo(TW - 30, base);
        g.stroke();
        g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(SEAM + 12, time); g.lineTo(TW - 30, time); g.stroke();
        for (let x = SEAM + 20; x < TW - 30; x += 18) { g.beginPath(); g.moveTo(x, time); g.lineTo(x, time - 9); g.stroke(); }
        for (let x0 = SEAM + 60; x0 < TW - 120; x0 += 150) { g.beginPath(); g.moveTo(x0 + 3, base + 14); g.lineTo(x0 + 3, base + 34); g.stroke(); }
        return c;
    };
})();
const drawLabel = (g: CanvasRenderingContext2D, reveal: number) => {
    g.save();
    g.beginPath(); g.rect(0, 0, SEAM + 40 + reveal * 560, TH); g.clip();
    g.fillStyle = 'rgba(245,243,236,0.95)';
    g.font = 'italic 22px sans-serif';
    g.fillText('Simple muscle twitch  ·  frog gastrocnemius  ·  Batch A', SEAM + 40, TH * 0.22);
    g.restore();
};

// --- What the frame loop reads and changes ---
interface Sim {
    phi: number;                 // the drum's turn about its own axis
    hold: boolean;               // the "hold to turn" button is down
    drag: boolean;               // the drum is being dragged round
    soot: Float32Array; heat: Float32Array;
    scorched: number;            // bin where the paper burnt, or -1
    done: boolean;
    trace: number; label: number;  // how much of the record and of its label are on the paper (0..1)
    started: boolean;            // the student has begun turning the drum
    since: number;               // when the smoking step began
    dirty: boolean;
}
const newSim = (): Sim => ({ phi: 0, hold: false, drag: false, soot: new Float32Array(NA), heat: new Float32Array(NA), scorched: -1, done: false, trace: 0, label: 0, dirty: true, started: false, since: performance.now() });

const paint = (g: CanvasRenderingContext2D, s: Sim) => {
    g.globalAlpha = 1;
    g.fillStyle = '#f7f5ef'; g.fillRect(0, 0, TW, TH);
    let sum = 0;
    const w = TW / NA;
    for (let b = 0; b < NA; b++) {
        const d = dark(s.soot[b]);
        sum += d;
        // A coat thick enough to pass is drawn as full, deep soot-black; thinner soot as a grey veil
        const a = Math.min(1, d / DONE_AT) ** 0.85;
        if (a > 0.01) { g.fillStyle = `rgba(9,8,6,${a.toFixed(3)})`; g.fillRect(b * w, 0, w + 1, TH); }
    }
    const mean = sum / NA;
    if (mean > 0.03) { g.globalAlpha = Math.min(1, mean * 0.8); g.drawImage(grainCanvas(), 0, 0); g.globalAlpha = 1; }
    if (s.scorched >= 0) {
        const cx = (s.scorched + 0.5) * w;
        for (let i = 0; i < 6; i++) {
            const y = TH * (0.15 + 0.7 * Math.random()), rx = 14 + Math.random() * 22, ry = 20 + Math.random() * 40;
            const grd = g.createRadialGradient(cx, y, 0, cx, y, Math.max(rx, ry));
            grd.addColorStop(0, 'rgba(110,60,20,0.95)'); grd.addColorStop(0.7, 'rgba(150,95,40,0.6)'); grd.addColorStop(1, 'rgba(150,95,40,0)');
            g.fillStyle = grd;
            g.beginPath(); g.ellipse(cx, y, rx, ry, 0, 0, 2 * Math.PI); g.fill();
        }
    }
    // The glued overlap
    g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, 0, SEAM, TH);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(SEAM - 1, 0, 1.5, TH);
    if (s.trace > 0) { const rw = Math.max(1, Math.round(s.trace * TW)); g.drawImage(traceCanvas(), 0, 0, rw, TH, 0, 0, rw, TH); }
    if (s.label > 0) drawLabel(g, s.label);
};

// --- The steps ---
type StepId = 'paste' | 'stand' | 'burner' | 'smoke' | 'mount';
type ViewId = 'whole' | 'paste' | 'stand' | 'burner' | 'smoke' | 'kymo' | 'tray' | 'dry';
interface Step { id: StepId; name: string; title: string; text: string; view: ViewId; choices?: Choice[]; dur: number; doing: string }
const STEPS: Step[] = [
    {
        id: 'paste', name: 'Paste', title: 'Paste the glazed paper on the drum', view: 'paste', dur: 3600, doing: 'Pasting the paper…',
        text: 'A sheet of white glazed paper is pasted on the drum. How must it fit?',
        choices: [
            { label: 'Tightly and evenly all round, with its end glued down over the start', ok: true, say: 'Right. Paper that does not fit evenly and tightly round the cylinder gets burnt while it is being smoked (Ghai p. 314).' },
            { label: 'Loosely, so that it can be slipped off easily after the experiment', ok: false, say: 'Wherever the paper stands away from the drum, the flame burns it while smoking (Ghai p. 314). After the experiment it is simply cut at the joint and taken off (Pal p. 441).' },
            { label: 'Held only at the joint with a pin, so that it lies flat', ok: false, say: 'The paper is pasted, and must fit evenly and tightly all round (Ghai p. 314): wherever it is loose the flame burns it.' },
        ],
    },
    {
        id: 'stand', name: 'Stand', title: 'Put the drum on the smoking stand', view: 'stand', dur: 3600, doing: 'Putting the drum on the stand…',
        text: 'The drum is smoked off the kymograph. Where does it go?',
        choices: [
            { label: 'On the horizontal arm of the smoking stand, over the burner', ok: true, say: 'Right (Pal p. 441, Fig. 58.16; Ghai p. 314). On the arm it can be turned by hand over the flame.' },
            { label: 'Back on the kymograph, with the burner held under it', ok: false, say: 'The drum is smoked on the smoking stand (Pal p. 441): it lies on a horizontal arm and is turned by hand over the burner, and the soot falls on the stand, not on the machine.' },
            { label: 'Standing on the bench, with the burner held beside it', ok: false, say: 'It goes on the horizontal arm (the cylinder holder) of the smoking stand, so that it can be turned over the flame (Pal Fig. 58.16).' },
        ],
    },
    {
        id: 'burner', name: 'Burner', title: 'Light the burner', view: 'burner', dur: 2400, doing: 'Lighting the burner…',
        text: 'What kind of flame is wanted for smoking?',
        choices: [
            { label: 'An intensely black, smoky flame: coal gas passed through benzene or kerosene in the burner\'s handle', ok: true, say: 'Right (Ghai p. 314; Jain p. 70, kerosene soot). Now start turning the drum: the flame must never play on one spot.' },
            { label: 'A clean blue flame, like a Bunsen burner\'s with its air hole open', ok: false, say: 'A clean blue flame burns its fuel completely and gives no soot: it would only heat and scorch the paper. Smoking needs an intensely black flame (Ghai p. 314).' },
            { label: 'A spirit lamp', ok: false, say: 'Spirit burns with an almost clean flame and gives hardly any soot. The burner is fed with benzene or kerosene so that its flame is intensely black (Ghai p. 314).' },
        ],
    },
    {
        id: 'smoke', name: 'Smoke', title: 'Smoke the paper', view: 'smoke', dur: 0, doing: '',
        text: 'Turn the drum by hand over the flame: drag it up or down, or press Start turning. Aim at a thin, uniformly black layer of soot all round. Keep it turning: on a drum that is not turning, the flame burns the paper.',
    },
    {
        id: 'mount', name: 'Kymograph', title: 'Put the drum back on the kymograph', view: 'kymo', dur: 4200, doing: 'Mounting the drum on the kymograph…',
        text: 'The burner is put out and the smoked drum goes back on the kymograph\'s spindle. How is it fixed there?',
        choices: [
            { label: 'Slipped on the spindle and locked with the drum-grip latch', ok: true, say: 'Right. The latch keeps the drum from sliding down the shaft (Jain p. 70); a loosely fixed cylinder shifts on the spindle and spoils the result (Ghai p. 313). The drum is ready for an experiment.' },
            { label: 'Just rested on the spindle: its weight holds it', ok: false, say: 'A loosely fixed cylinder shifts its position on the spindle, which invalidates the result (Ghai p. 313). It is locked with the drum-grip latch (Jain p. 70).' },
            { label: 'Pressed on firmly by hand, holding it round the smoked paper', ok: false, say: 'Fingers on the soot rub it off and leave marks on the paper. The drum is held by its ends, slipped on the spindle and locked with its latch (Jain p. 70).' },
        ],
    },
];
const stepIndex = (id: StepId) => STEPS.findIndex(s => s.id === id);
const I_STAND = stepIndex('stand'), I_BURNER = stepIndex('burner'), I_SMOKE = stepIndex('smoke'), I_MOUNT = stepIndex('mount');

// Fixing the record (Pal p. 441; Ghai p. 314), after the set-up
type FixId = 'record' | 'label' | 'cut' | 'varnish' | 'hang';
interface Fix { id: FixId; title: string; text: string; view: ViewId; dur: number; doing: string; action?: string; choices?: Choice[]; done: string }
const FIXES: Fix[] = [
    {
        id: 'record', title: 'Take a record', view: 'kymo', dur: 4200, doing: 'Recording…', action: 'Run the drum and record',
        text: 'The drum is ready for an experiment. Here it runs once round under a writing lever, which scratches a record of simple muscle twitches and a time trace in the soot.',
        done: 'The writing point scratched the soot away, leaving white lines on the black paper.',
    },
    {
        id: 'label', title: 'Label the record', view: 'kymo', dur: 3000, doing: 'Writing the label…',
        text: 'Before the record is fixed, what is done?',
        choices: [
            { label: 'It is labelled: the experiment, the date and the batch, written in the soot', ok: true, say: 'Right: labelling is done before varnishing (Pal p. 441), as the varnish fixes the soot and nothing more can be scratched on it.' },
            { label: 'The soot where there is no record is wiped off', ok: false, say: 'The soot is left as it is: the record is the white lines on the black. What is done first is labelling it (Pal p. 441).' },
            { label: 'Nothing: it is varnished at once and labelled when dry', ok: false, say: 'Once varnished, the soot is fixed and cannot be written in. Labelling is done before varnishing (Pal p. 441).' },
        ],
        done: 'The label is scratched in the soot with a pointed stylus.',
    },
    {
        id: 'cut', title: 'Take the paper off', view: 'kymo', dur: 3600, doing: 'Cutting the paper off the drum…', action: 'Cut the paper at the joint',
        text: 'The paper is cut through at the joint and taken off the drum.',
        done: 'The sheet is off the drum, held by its edges so the soot is not touched.',
    },
    {
        id: 'varnish', title: 'Varnish the record', view: 'tray', dur: 5200, doing: 'Passing it through the varnish…',
        text: 'The tray holds the varnish. How is the record passed through it?',
        choices: [
            { label: 'Once, graph side up, through 2 % shellac or resin in methylated spirit', ok: true, say: 'Right (Ghai p. 314; Pal p. 441: 2 % resin). The spirit evaporates and leaves a fine coat of shellac or resin over the soot.' },
            { label: 'Graph side down, and left to soak for ten minutes', ok: false, say: 'It is passed once through the solution, graph side up (Ghai p. 314). The soot only needs a thin coat to hold it.' },
            { label: 'Through water, which sets the soot', ok: false, say: 'Water does nothing to hold the soot. The fixing medium is 2 % shellac or resin in methylated spirit (Ghai p. 314).' },
        ],
        done: 'The excess varnish has drained back into the tray.',
    },
    {
        id: 'hang', title: 'Dry it', view: 'dry', dur: 3600, doing: 'Hanging it up…', action: 'Hang it up to dry',
        text: 'The varnished record is clipped and hung up until it is completely dry.',
        done: 'When it dries, a fine coat of shellac or resin remains on the paper, and the record is permanent (Ghai p. 314).',
    },
];

// --- Camera views ---
const VIEWS: Record<ViewId, View> = {
    whole: { center: [-12, 22, 10], halfW: 90, halfH: 32, from: [0.1, 0.45, 1] },
    paste: { center: [34, 8, 36], halfW: 36, halfH: 15, from: [0.15, 0.7, 1] },
    stand: { center: [8, 18, 4], halfW: 38, halfH: 20, from: [0.35, 0.3, 1] },
    burner: { center: [0, 15, 4], halfW: 22, halfH: 14, from: [0.45, 0.15, 1] },
    smoke: { center: [0, 19, 2], halfW: 20, halfH: 14, from: [0.35, 0.05, 1] },
    kymo: { center: [46, 28, 6], halfW: 30, halfH: 26, from: [0.25, 0.25, 1] },
    tray: { center: [-52, 6, 22], halfW: 40, halfH: 18, from: [0.1, 0.9, 0.8] },
    dry: { center: [-56, 38, -20], halfW: 34, halfH: 18, from: [0.1, 0.15, 1] },
};

// --- Small modelling helpers ---
type V3 = [number, number, number];
const Mat = ({ color, metal = 0.1, rough = 0.5 }: { color: string; metal?: number; rough?: number }) => (
    <meshStandardMaterial color={color} metalness={metal} roughness={rough} />
);
const Cyl = ({ r, h, pos, rot, r2, seg: n = 24, children }: { r: number; h: number; pos: V3; rot?: V3; r2?: number; seg?: number; children: React.ReactNode }) => (
    <mesh position={pos} rotation={rot}><cylinderGeometry args={[r2 ?? r, r, h, n]} />{children}</mesh>
);
const Box = ({ size, pos, rot, children }: { size: V3; pos: V3; rot?: V3; children: React.ReactNode }) => (
    <mesh position={pos} rotation={rot}><boxGeometry args={size} />{children}</mesh>
);
const Hose = ({ pts, r, children }: { pts: V3[]; r: number; children: React.ReactNode }) => {
    const geo = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 48, r, 10, false), [pts, r]);
    return <mesh geometry={geo}>{children}</mesh>;
};
const CHROME = <Mat color="#dfe3e7" metal={1} rough={0.18} />;
const WOOD = '#8a5a35';

// The smoking stand (Pal Fig. 58.16; Abron's drum stand): a wooden board with a sunk tray for the soot, a cast foot
// and upright rod, a boss with a wing nut carrying the horizontal arm on which the drum turns, and the tube burner on
// two cradles below, its handle running out to the front with a wooden grip and the gas tubing
const SmokingStand = ({ onHover }: { onHover: Hover }) => {
    const gasPts = useMemo<V3[]>(() => [[0, 1.2, 26], [-1, 0.8, 34], [-2, 0.8, 50], [-2, -1, 58.6], [-2, -14, 60]], []);
    return (
        <group>
            <group {...hoverProps(onHover, 'Smoking stand')}>
                <Box size={[48, 2.5, 30]} pos={[0, 1.25, 0]}><Mat color={WOOD} rough={0.7} /></Box>
                <Box size={[40, 0.4, 22]} pos={[2, 2.6, 0]}><Mat color="#9aa0a5" metal={0.6} rough={0.4} /></Box>
                <Cyl r={4.2} r2={1.4} h={5} pos={[ROD_X, 5, 0]}><Mat color="#c9cdd1" metal={0.8} rough={0.35} /></Cyl>
                <Cyl r={0.8} h={42} pos={[ROD_X, 23.5, 0]}>{CHROME}</Cyl>
                {/* Boss head, wing nut, and the horizontal arm (cylinder holder) */}
                <Box size={[2.6, 3, 2.6]} pos={[ROD_X, ARM_Y, 0]}><Mat color="#c9cdd1" metal={0.8} rough={0.35} /></Box>
                <Cyl r={0.35} h={2.4} pos={[ROD_X, ARM_Y, -2.4]} rot={[Math.PI / 2, 0, 0]}>{CHROME}</Cyl>
                {[-1, 1].map(s => <Box key={s} size={[0.3, 2.2, 1.4]} pos={[ROD_X + s * 1.2, ARM_Y, -3.7]} rot={[0, 0, s * 0.5]}><Mat color="#c9cdd1" metal={0.8} rough={0.35} /></Box>)}
                <Cyl r={0.65} h={30} pos={[ROD_X + 16, ARM_Y, 0]} rot={[0, 0, Math.PI / 2]}>{CHROME}</Cyl>
                <Cyl r={0.9} h={0.8} pos={[ROD_X + 31, ARM_Y, 0]} rot={[0, 0, Math.PI / 2]}>{CHROME}</Cyl>
            </group>
            <group {...hoverProps(onHover, 'Smoking burner (benzene or kerosene in its handle)')}>
                {/* Two cradles */}
                {[-6, 6].map(x => (
                    <group key={x}>
                        <Box size={[1, BURNER_Y - 2.5 - 1, 1]} pos={[x, 2.5 + (BURNER_Y - 3.5) / 2, 0]}><Mat color="#9aa0a5" metal={0.6} rough={0.4} /></Box>
                        <Box size={[1.2, 0.6, 4]} pos={[x, BURNER_Y - 1.9, 0]}><Mat color="#9aa0a5" metal={0.6} rough={0.4} /></Box>
                    </group>
                ))}
                {/* The tube burner, blue, closed at both ends, a row of jets along its top */}
                <Cyl r={1.6} h={19} pos={[0, BURNER_Y, 0]} rot={[0, 0, Math.PI / 2]} seg={32}><Mat color="#2456b8" metal={0.35} rough={0.4} /></Cyl>
                {[-1, 1].map(s => <Cyl key={s} r={1.7} h={0.6} pos={[s * 9.6, BURNER_Y, 0]} rot={[0, 0, Math.PI / 2]} seg={32}><Mat color="#1d3f86" metal={0.4} rough={0.4} /></Cyl>)}
                {JETS.map(x => <Cyl key={x} r={0.32} h={0.5} pos={[x, BURNER_Y + 1.6, 0]}><Mat color="#30343a" metal={0.6} rough={0.4} /></Cyl>)}
                {/* Handle: a pipe to the front and down, ending in a wooden grip */}
                <Hose pts={[[0, BURNER_Y - 1, 1.2], [0, BURNER_Y - 3, 6], [0, 5, 14], [0, 3.4, 18]]} r={0.55}>{CHROME}</Hose>
                <Cyl r={1.05} h={9} pos={[0, 2.4, 22]} rot={[Math.PI / 2 - 0.12, 0, 0]}><Mat color="#a0632e" rough={0.6} /></Cyl>
                <Hose pts={gasPts} r={0.6}><Mat color="#b5482d" rough={0.6} /></Hose>
            </group>
        </group>
    );
};
const JETS = [-7.2, -4.8, -2.4, 0, 2.4, 4.8, 7.2];
// Side profile of one flame from its base (y = -4.9 below the group's centre) to its tip
const FLAME_PROFILE = [[0, -4.9], [0.45, -4.3], [0.95, -2.6], [1.05, -0.6], [0.8, 1.6], [0.4, 3.4], [0, 4.6]].map(([r, y]) => new THREE.Vector2(r, y));
// A soft round puff of smoke, for sprites
const softPuff = () => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
};

// The flames along the burner, and the black smoke rising round the drum
const Flames = ({ lit }: { lit: () => number }) => {
    const group = useRef<THREE.Group>(null);
    const puffs = useRef<THREE.Group>(null);
    const puffTex = useMemo(softPuff, []);
    const seeds = useMemo(() => Array.from({ length: 16 }, (_, i) => ({ x: -8 + Math.random() * 16, z: (Math.random() - 0.5) * 6, ph: i / 16, sp: 0.35 + Math.random() * 0.2 })), []);
    useFrame(() => {
        const k = lit(), t = performance.now() / 1000;
        if (group.current) {
            group.current.visible = k > 0.01;
            group.current.children.forEach((m, i) => {
                const f = 0.85 + 0.15 * Math.sin(t * 17 + i * 1.7) + 0.08 * Math.sin(t * 29 + i);
                m.scale.set(1 + 0.08 * Math.sin(t * 23 + i), k * f, 1);
            });
        }
        if (puffs.current) {
            puffs.current.visible = k > 0.01;
            puffs.current.children.forEach((m, i) => {
                const s = seeds[i], p = (t * s.sp + s.ph) % 1;
                // Smoke rolls up round the drum and on above it
                const side = s.z >= 0 ? 1 : -1;
                const y = BURNER_Y + 7 + p * 30, out = p < 0.45 ? PR * Math.sin((p / 0.45) * Math.PI / 2) + 1 : PR + 1 - (p - 0.45) * 4;
                m.position.set(s.x, y, side * Math.max(1, out) + s.z * 0.3);
                const sc = (2.2 + p * 5) * k;
                m.scale.setScalar(sc);
                ((m as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 0.3 * (1 - p) * (1 - p) * k;
            });
        }
    });
    return (
        <group>
            <group ref={group}>
                {JETS.map(x => (
                    <group key={x} position={[x, BURNER_Y + 1.7, 0]}>
                        {/* A smoky (luminous) flame: orange-yellow, wider in the middle, tipped with soot */}
                        <mesh position={[0, 4.9, 0]}>
                            <latheGeometry args={[FLAME_PROFILE, 16]} />
                            <meshBasicMaterial color="#ff9124" transparent opacity={0.82} depthWrite={false} side={THREE.DoubleSide} />
                        </mesh>
                        <mesh position={[0, 3.4, 0]} scale={[0.55, 0.62, 0.55]}>
                            <latheGeometry args={[FLAME_PROFILE, 12]} />
                            <meshBasicMaterial color="#ffe08a" transparent opacity={0.9} depthWrite={false} side={THREE.DoubleSide} />
                        </mesh>
                        <mesh position={[0, 9.2, 0]} scale={[0.55, 1, 0.55]}>
                            <coneGeometry args={[0.7, 2.2, 10, 1, true]} />
                            <meshBasicMaterial color="#2a1d12" transparent opacity={0.75} depthWrite={false} side={THREE.DoubleSide} />
                        </mesh>
                    </group>
                ))}
            </group>
            <group ref={puffs}>
                {seeds.map((_, i) => (
                    <sprite key={i}>
                        <spriteMaterial map={puffTex} color="#14110d" transparent opacity={0.3} depthWrite={false} />
                    </sprite>
                ))}
            </group>
        </group>
    );
};

// The drum: the kymograph's 6 inch drum with cross-spoked ends and a clamp sleeve, with the paper round it. The bare
// drum is bright metal, so the only black on it is soot. Local axis y, centred on the origin.
const ALU = '#c3c8cc';
const DrumBody = () => (
    <group>
        <mesh><cylinderGeometry args={[R, R, H, 96, 1, true]} /><meshStandardMaterial color={ALU} metalness={0.8} roughness={0.35} side={THREE.DoubleSide} /></mesh>
        {[-H / 2 + 0.15, H / 2 - 0.4].map(y => (
            <group key={y} position={[0, y, 0]}>
                <Box size={[R * 2 - 0.2, 0.5, 0.9]} pos={[0, 0, 0]}><Mat color={ALU} metal={0.8} rough={0.35} /></Box>
                <Box size={[0.9, 0.5, R * 2 - 0.2]} pos={[0, 0, 0]}><Mat color={ALU} metal={0.8} rough={0.35} /></Box>
                <Cyl r={1.6} h={1} pos={[0, 0, 0]}><Mat color={ALU} metal={0.8} rough={0.35} /></Cyl>
            </group>
        ))}
        <Cyl r={1.25} h={2} pos={[0, H / 2 + 0.9, 0]}>{CHROME}</Cyl>
    </group>
);

// --- The scene ---
interface UI { step: number; fix: number; anim: { id: string; t0: number; dur: number } | null; lift: number }
const pAnim = (ui: UI, id: string) => (ui.anim && ui.anim.id === id ? Math.min(1, (performance.now() - ui.anim.t0) / ui.anim.dur) : null);

const Scene = ({ ui, sim, tex, onHover }: {
    ui: React.MutableRefObject<UI>; sim: React.MutableRefObject<Sim>; tex: THREE.CanvasTexture; onHover: Hover;
}) => {
    const drum = useRef<THREE.Group>(null);
    const spin = useRef<THREE.Group>(null);
    const paper = useRef<THREE.Mesh>(null);
    const sheet = useRef<THREE.Group>(null);
    const controls = useThree(s => s.controls) as unknown as { enabled: boolean } | null;
    const kymo = useKymograph();
    ui.current.lift = kymo.state.lift;
    const tmp = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3() }), []);
    const sheetBack = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f4f2ec', roughness: 0.6 }), []);
    // A blank canvas shows as black: paint the paper as soon as the scene is up
    useEffect(() => { sim.current.dirty = true; }, [sim]);

    // How lit the burner is, 0..1
    const litNow = () => {
        const u = ui.current;
        const p = pAnim(u, 'burner');
        if (p !== null) return seg(p, 0.35, 0.6);
        const pm = pAnim(u, 'mount');
        if (pm !== null) return 1 - seg(pm, 0, 0.12);
        return u.step > I_BURNER && u.step <= I_SMOKE ? 1 : 0;
    };

    // The drum's place, and how much of the sheet is round it
    const kymoPose = (): Pose => ({ pos: new THREE.Vector3(KX, KYMO_Y_LOW + ui.current.lift + H / 2, 0), tilt: 0 });
    const between = (a: Pose, b: Pose, p: number): Pose => {
        const e = smooth(p);
        const pos = tmp.a.copy(a.pos).lerp(b.pos, e).clone();
        pos.y += Math.sin(Math.PI * e) * 14;          // lifted clear on the way
        return { pos, tilt: a.tilt + (b.tilt - a.tilt) * smooth(seg(p, 0.2, 0.8)) };
    };

    useFrame((_, dtRaw) => {
        const u = ui.current, s = sim.current, dt = Math.min(0.1, dtRaw);
        // --- Pose ---
        let pose: Pose = POSE.bench;
        let wrap = 1;
        const pPaste = pAnim(u, 'paste'), pStand = pAnim(u, 'stand'), pMount = pAnim(u, 'mount'), pCut = pAnim(u, 'cut');
        // The drum is on the bench until the stand step is done, on the stand until the mounting step is done
        if (pStand !== null) pose = between(POSE.bench, POSE.stand, pStand);
        else if (pMount !== null) pose = between(POSE.stand, kymoPose(), pMount);
        else if (u.step <= I_STAND) pose = POSE.bench;
        else if (u.step <= I_MOUNT) pose = POSE.stand;
        else pose = kymoPose();
        if (u.step === 0) wrap = pPaste !== null ? seg(pPaste, 0.3, 1) : 0;
        const cutDone = u.step >= STEPS.length && u.fix > FIXES.findIndex(f => f.id === 'cut');
        if (pCut !== null) wrap = 1 - seg(pCut, 0, 0.6);
        else if (cutDone) wrap = 0;
        if (drum.current) {
            drum.current.position.copy(pose.pos);
            drum.current.rotation.set(0, 0, pose.tilt);
        }
        // --- Turning: by the button, by dragging, or by the kymograph while recording ---
        const pRec = pAnim(u, 'record');
        if (pRec !== null) { s.phi = -pRec * 2 * Math.PI; s.trace = pRec; s.dirty = true; }
        const pLab = pAnim(u, 'label');
        if (pLab !== null) { s.label = pLab; s.dirty = true; }
        const smoking = u.step === I_SMOKE && !u.anim && !s.done && s.scorched < 0;
        if (smoking && s.hold) s.phi += TURN * dt;
        if (spin.current) spin.current.rotation.y = s.phi;
        // --- Soot and heat, where the flame touches the paper ---
        // Heat counts once the student has begun turning (or has left the drum standing for 8 s)
        if (smoking && litNow() > 0.5 && (s.started || performance.now() - s.since > 8000)) {
            const under = Math.PI / 2 - s.phi;
            let hot = 0;
            for (let b = 0; b < NA; b++) {
                const th = ((b + 0.5) / NA) * 2 * Math.PI;
                let d = th - under; d = Math.atan2(Math.sin(d), Math.cos(d));
                const g = Math.exp(-(d * d) / (2 * SIGMA * SIGMA));
                if (g > 0.002) s.soot[b] += RATE * dt * g;
                s.heat[b] += dt * (g - HEAT_LOSS * s.heat[b]);
                if (s.heat[b] > hot) hot = s.heat[b];
                if (s.heat[b] > SCORCH && s.scorched < 0) s.scorched = b;
            }
            s.dirty = true;
            let min = 1;
            for (let b = 0; b < NA; b++) min = Math.min(min, dark(s.soot[b]));
            if (min >= DONE_AT && s.scorched < 0) s.done = true;
        }
        // --- Repaint the paper ---
        if (s.dirty) { paint((tex.image as HTMLCanvasElement).getContext('2d')!, s); tex.needsUpdate = true; s.dirty = false; }
        // --- The paper round the drum: rebuilt when its wrap changes ---
        const w = Math.round(wrap * 100) / 100, pm = paper.current;
        if (pm) {
            pm.visible = w > 0.005;
            if (pm.visible && pm.geometry.userData.wrap !== w) {
                pm.geometry.dispose();
                pm.geometry = new THREE.CylinderGeometry(PR, PR, H - 0.1, 128, 1, true, 2 * Math.PI * (1 - w), 2 * Math.PI * w);
                pm.geometry.userData.wrap = w;
            }
        }
        // --- The loose sheet: being pasted, cut off, varnished or hung ---
        const sh = sheet.current;
        if (sh) {
            const show = (pPaste !== null) || (u.step === 0 && !u.anim) || pCut !== null || cutDone;
            sh.visible = show;
            if (show) {
                let len = L, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0];
                const front = (c: THREE.Vector3, dir: 1 | -1, l: number): V3 => [c.x + dir * l / 2, c.y, c.z + PR + 0.05];
                if (u.step === 0) {
                    const flat: V3 = [BENCH_PASTE[0], 0.06, 44];
                    if (pPaste === null) { pos = flat; rot = [-Math.PI / 2, 0, 0]; }
                    else {
                        const a = seg(pPaste, 0, 0.3), q = seg(pPaste, 0.3, 1);
                        len = L * (1 - q);
                        const up = front(POSE.bench.pos, 1, len);
                        const e = smooth(a);
                        pos = [flat[0] + (up[0] - flat[0]) * e, flat[1] + (up[1] - flat[1]) * e + Math.sin(Math.PI * e) * 6, flat[2] + (up[2] - flat[2]) * e];
                        rot = [-Math.PI / 2 * (1 - e), 0, 0];
                    }
                } else {
                    const kc = kymoPose().pos;
                    const benchFlat: V3 = [TRAY[0], 0.06, 36];
                    const inTray: V3 = [TRAY[0], 1.3, TRAY[2]];
                    const hung: V3 = [(LINE.x0 + LINE.x1) / 2, LINE.y - H / 2 - 0.6, LINE.z];
                    const pVar = pAnim(u, 'varnish'), pHang = pAnim(u, 'hang');
                    const varnishDone = u.fix > FIXES.findIndex(f => f.id === 'varnish');
                    const hangDone = u.fix > FIXES.findIndex(f => f.id === 'hang');
                    if (pCut !== null) {
                        const q = seg(pCut, 0, 0.6), m = smooth(seg(pCut, 0.6, 1));
                        len = L * q;
                        const off = front(kc, -1, len);
                        pos = [off[0] + (benchFlat[0] - off[0]) * m, off[1] + (benchFlat[1] - off[1]) * m + Math.sin(Math.PI * m) * 20, off[2] + (benchFlat[2] - off[2]) * m];
                        rot = [-Math.PI / 2 * m, 0, 0];
                    } else if (pVar !== null) {
                        // Over the tray, down into the varnish and along it once, up, held to drain
                        const d1 = smooth(seg(pVar, 0, 0.25)), d2 = seg(pVar, 0.25, 0.7), d3 = smooth(seg(pVar, 0.7, 0.85));
                        const x = benchFlat[0] + (inTray[0] - 8 - benchFlat[0]) * d1 + 16 * d2;
                        const y = d1 < 1 ? 0.06 + Math.sin(Math.PI * d1) * 10 : inTray[1] + d3 * 14;
                        const z = benchFlat[2] + (inTray[2] - benchFlat[2]) * d1;
                        pos = [x, y, z]; rot = [-Math.PI / 2 + d3 * 0.9, 0, 0];
                    } else if (pHang !== null) {
                        const m = smooth(pHang);
                        const from: V3 = [inTray[0] + 8, inTray[1] + 14, inTray[2]];
                        pos = [from[0] + (hung[0] - from[0]) * m, from[1] + (hung[1] - from[1]) * m + Math.sin(Math.PI * m) * 6, from[2] + (hung[2] - from[2]) * m];
                        rot = [(-Math.PI / 2 + 0.9) * (1 - m), 0, 0];
                    } else if (hangDone) { pos = hung; rot = [0, 0, 0]; }
                    else if (varnishDone) { pos = [inTray[0] + 8, inTray[1] + 14, inTray[2]]; rot = [-Math.PI / 2 + 0.9, 0, 0]; }
                    else { pos = benchFlat; rot = [-Math.PI / 2, 0, 0]; }
                }
                sh.position.set(...pos);
                sh.rotation.set(...rot);
                sh.scale.set(Math.max(0.001, len), 1, 1);
            }
        }
    });

    // Dragging the drum round while smoking
    const last = useRef(0);
    const down = (e: ThreeEvent<PointerEvent>) => {
        if (ui.current.step !== I_SMOKE || ui.current.anim) return;
        e.stopPropagation();
        (e.target as unknown as Element).setPointerCapture?.(e.pointerId);
        sim.current.drag = true; sim.current.started = true; last.current = e.clientY;
        if (controls) controls.enabled = false;
    };
    const move = (e: ThreeEvent<PointerEvent>) => {
        if (!sim.current.drag) return;
        const s = sim.current;
        if (s.done || s.scorched >= 0) return;
        s.phi += (e.clientY - last.current) * 0.012;
        last.current = e.clientY;
    };
    const up = (e: ThreeEvent<PointerEvent>) => {
        if (!sim.current.drag) return;
        sim.current.drag = false;
        (e.target as unknown as Element).releasePointerCapture?.(e.pointerId);
        if (controls) controls.enabled = true;
    };

    return (
        <group>
            {/* Bench */}
            <Box size={[176, 3, 96]} pos={[-10, -1.5, 10]}><Mat color="#4a2c1c" rough={0.8} /></Box>
            <SmokingStand onHover={onHover} />
            <Flames lit={litNow} />
            <group position={[KX, 0, 0]} {...hoverProps(onHover, 'Kymograph')}>
                <KymographModel active={null} onHover={() => { }} onSelect={() => { }} kymo={kymo} bare noDrum />
            </group>

            {/* The drum, with the paper on it */}
            <group ref={drum} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} {...hoverProps(onHover, 'Drum')}>
                <group ref={spin}>
                    <DrumBody />
                    <mesh ref={paper} visible={false}>
                        <cylinderGeometry args={[PR, PR, H - 0.1, 8, 1, true]} />
                        <meshStandardMaterial map={tex} roughness={0.95} envMapIntensity={0.5} side={THREE.FrontSide} />
                    </mesh>
                </group>
            </group>

            {/* The loose sheet, its graph side on +z (+y when lying flat); scaled along x to its length */}
            <group ref={sheet} visible={false}>
                <mesh><planeGeometry args={[1, H]} /><meshStandardMaterial map={tex} roughness={0.95} envMapIntensity={0.5} side={THREE.FrontSide} /></mesh>
                <mesh rotation={[0, Math.PI, 0]} material={sheetBack}><planeGeometry args={[1, H]} /></mesh>
            </group>

            {/* Varnish tray, and its bottle */}
            <group {...hoverProps(onHover, 'Varnish tray: 2 % shellac or resin in methylated spirit')}>
                <Box size={[54, 0.5, 22]} pos={[TRAY[0], 0.25, TRAY[2]]}><Mat color="#c9cdd1" metal={0.7} rough={0.35} /></Box>
                {[-1, 1].map(s => <Box key={`x${s}`} size={[54, 3, 0.5]} pos={[TRAY[0], 1.5, TRAY[2] + s * 10.75]}><Mat color="#c9cdd1" metal={0.7} rough={0.35} /></Box>)}
                {[-1, 1].map(s => <Box key={`z${s}`} size={[0.5, 3, 22]} pos={[TRAY[0] + s * 26.75, 1.5, TRAY[2]]}><Mat color="#c9cdd1" metal={0.7} rough={0.35} /></Box>)}
                <mesh position={[TRAY[0], 1.9, TRAY[2]]} rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[53, 21]} />
                    <meshPhysicalMaterial color="#c58a2c" transparent opacity={0.55} roughness={0.08} clearcoat={1} depthWrite={false} />
                </mesh>
            </group>
            <group position={[TRAY[0] + 21, 0, TRAY[2] - 17]} {...hoverProps(onHover, 'Varnish')}>
                <Cyl r={4} h={14} pos={[0, 7, 0]} seg={32}><meshPhysicalMaterial color="#b97a26" roughness={0.1} clearcoat={1} /></Cyl>
                <Cyl r={2} h={3} pos={[0, 15.5, 0]}><Mat color="#1f2937" /></Cyl>
                <mesh position={[0, 7, 0]}><cylinderGeometry args={[4.05, 4.05, 6, 32, 1, true, -0.9, 1.8]} /><Mat color="#f1ecdf" rough={0.8} /></mesh>
                <Text font={LABEL_FONT_BOLD} position={[0, 7, 4.12]} fontSize={0.85} maxWidth={6} textAlign="center" color="#1f2937" anchorX="center" anchorY="middle" lineHeight={1.1}>{'VARNISH\n2% shellac in\nmeth. spirit'}</Text>
            </group>

            {/* Drying line: two stands, a cord and two clips */}
            <group {...hoverProps(onHover, 'Drying line')}>
                {[LINE.x0, LINE.x1].map(x => (
                    <group key={x}>
                        <Cyl r={3} r2={1} h={2} pos={[x, 1, LINE.z]}><Mat color="#3b3f45" metal={0.5} rough={0.4} /></Cyl>
                        <Cyl r={0.5} h={LINE.y + 2} pos={[x, (LINE.y + 2) / 2, LINE.z]}>{CHROME}</Cyl>
                    </group>
                ))}
                <Cyl r={0.12} h={LINE.x1 - LINE.x0} pos={[(LINE.x0 + LINE.x1) / 2, LINE.y, LINE.z]} rot={[0, 0, Math.PI / 2]} seg={8}><Mat color="#e5e1d6" rough={0.9} /></Cyl>
                {[-1, 1].map(s => <Box key={s} size={[1, 3.2, 1.2]} pos={[(LINE.x0 + LINE.x1) / 2 + s * (L / 2 - 3), LINE.y - 0.8, LINE.z]}><Mat color="#c49a62" rough={0.7} /></Box>)}
            </group>
        </group>
    );
};

// --- The practical ---
export const SmokingDrum: React.FC<{ onBack: () => void }> = ({ onBack }) => {
    const [sceneBg, setSceneBg] = useState(DARK_BG);
    const [hovered, setHovered] = useState<string | null>(null);
    const [step, setStep] = useState(0);
    const [fix, setFix] = useState(0);
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [smoke, setSmoke] = useState({ cover: 0, hot: false, scorched: false, done: false, started: false });
    const ui = useRef<UI>({ step: 0, fix: 0, anim: null, lift: 3.5 });
    ui.current.step = step; ui.current.fix = fix;
    const sim = useRef<Sim>(newSim());
    const tex = useMemo(() => {
        const c = document.createElement('canvas'); c.width = TW; c.height = TH;
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
        return t;
    }, []);
    useEffect(() => () => tex.dispose(), [tex]);
    const timers = useRef<number[]>([]);
    const clearTimers = () => { timers.current.forEach(id => clearTimeout(id)); timers.current = []; };
    useEffect(() => () => clearTimers(), []);
    const setupDone = step >= STEPS.length;
    const fixesDone = fix >= FIXES.length;

    // --- Camera ---
    const [viewId, setViewId] = useState<ViewId>('whole');
    const [viewNonce, setViewNonce] = useState(0);
    const userCam = useRef(false);
    const goView = (id: ViewId) => { setViewId(id); setViewNonce(n => n + 1); };
    const handleUserMove = useCallback(() => { userCam.current = true; }, []);
    useEffect(() => {
        userCam.current = false;
        goView(setupDone ? (fixesDone ? 'dry' : FIXES[fix].view) : STEPS[step].view);
    }, [step, fix]);   // eslint-disable-line react-hooks/exhaustive-deps

    // --- Progress of the smoking, read from the frame loop a few times a second ---
    useEffect(() => {
        if (step !== I_SMOKE) return;
        sim.current.since = performance.now();
        const id = window.setInterval(() => {
            const s = sim.current;
            let n = 0, hot = 0;
            for (let b = 0; b < NA; b++) { if (dark(s.soot[b]) >= DONE_AT) n++; hot = Math.max(hot, s.heat[b]); }
            setSmoke(prev => {
                const next = { cover: n / NA, hot: hot > 0.6 && s.scorched < 0 && !s.done, scorched: s.scorched >= 0, done: s.done, started: prev.started || s.hold || s.drag };
                return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
            });
        }, 150);
        return () => clearInterval(id);
    }, [step]);
    useEffect(() => {
        if (step !== I_SMOKE) return;
        if (smoke.done) setFeedback({ ok: true, text: 'A thin, even black layer of soot all round. Put the burner out.' });
        else if (smoke.scorched) setFeedback({ ok: false, text: 'The paper is scorched: the flame played on it while the drum stood still (Ghai p. 314). A burnt paper cannot be written on; paste on fresh paper and smoke it again, keeping the drum turning.' });
    }, [smoke.done, smoke.scorched]);   // eslint-disable-line react-hooks/exhaustive-deps

    // --- The state once the steps before step i are done ---
    const applyDone = (i: number) => {
        const s = sim.current;
        const fresh = newSim();
        if (i > I_SMOKE) fresh.soot.fill(1.4);
        fresh.phi = i > I_SMOKE ? s.phi : 0;
        sim.current = fresh;
        setSmoke({ cover: i > I_SMOKE ? 1 : 0, hot: false, scorched: false, done: i > I_SMOKE, started: false });
    };

    const play = (id: string, dur: number, then: () => void) => {
        clearTimers();
        setBusy(true);
        ui.current.anim = { id, t0: performance.now(), dur };
        timers.current.push(window.setTimeout(() => { ui.current.anim = null; setBusy(false); then(); }, dur));
    };
    const cur = STEPS[Math.min(step, STEPS.length - 1)];
    const curFix = FIXES[Math.min(fix, FIXES.length - 1)];
    const nextStep = () => setStep(i => i + 1);

    const choose = (c: Choice) => {
        if (busy) return;
        if (!c.ok) { setFeedback({ ok: false, text: c.say }); return; }
        setFeedback({ ok: true, text: c.say });
        play(cur.id, cur.dur, nextStep);
    };
    const chooseFix = (c: Choice) => {
        if (busy) return;
        if (!c.ok) { setFeedback({ ok: false, text: c.say }); return; }
        setFeedback({ ok: true, text: c.say });
        play(curFix.id, curFix.dur, () => { settle(curFix.id); setFix(f => f + 1); });
    };
    // The end state of an animation that draws on the paper
    const settle = (id: FixId) => {
        const s = sim.current;
        if (id === 'record') { s.trace = 1; s.phi = 0; }
        if (id === 'label') s.label = 1;
        s.dirty = true;
    };
    const doFix = () => {
        if (busy) return;
        setFeedback(null);
        const f = curFix;
        play(f.id, f.dur, () => { settle(f.id); setFeedback({ ok: true, text: f.done }); setFix(x => x + 1); });
    };
    const freshPaper = () => { applyDone(I_SMOKE); setFeedback(null); };
    const finishSmoking = () => { setFeedback(null); nextStep(); };

    const goToStep = (i: number) => {
        if (i >= step) return;
        clearTimers(); ui.current.anim = null; setBusy(false); setFeedback(null);
        applyDone(i); setFix(0); setStep(i);
    };
    const jumpToStep = (i: number) => {
        if (i <= step) return;
        clearTimers(); ui.current.anim = null; setBusy(false); setFeedback(null);
        applyDone(i); setFix(0); setStep(i);
    };
    const toFixing = () => jumpToStep(STEPS.length);
    const startAgain = () => goToStep(0);

    // The button starts and stops the drum turning; it stops by itself when the paper is done or burnt
    const [turning, setTurning] = useState(false);
    const toggleTurning = () => setTurning(t => !t);
    useEffect(() => { sim.current.hold = turning; if (turning) sim.current.started = true; }, [turning]);
    useEffect(() => { if (smoke.done || smoke.scorched || step !== I_SMOKE) setTurning(false); }, [smoke.done, smoke.scorched, step]);

    const viewButtons: [ViewId, string][] = [['smoke', 'Drum'], ['kymo', 'Kymograph'], ['tray', 'Tray'], ['whole', 'Whole bench']];

    return (
        <div className="flex flex-col h-[100dvh] bg-slate-950 text-slate-100 font-sans relative">
            <header className="flex items-center justify-between px-4 lg:px-6 py-3 lg:py-4 bg-slate-900 border-b border-slate-800 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <button onClick={onBack} aria-label="Back" className="p-2 hover:bg-slate-800 rounded-lg text-slate-400"><ArrowLeft className="w-5 h-5" /></button>
                    <div className="min-w-0">
                        <h1 className="text-lg lg:text-xl font-bold bg-gradient-to-r from-amber-300 to-slate-200 bg-clip-text text-transparent truncate">Smoking the Kymograph Drum</h1>
                        <p className="text-slate-400 text-xs truncate">Amphibian / Preparing the smoked paper, and fixing the record</p>
                    </div>
                </div>
                <button onClick={() => setSceneBg(b => (b === LIGHT_BG ? DARK_BG : LIGHT_BG))}
                    className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 border border-slate-700 transition-colors" title="Toggle Canvas Background">
                    {sceneBg === LIGHT_BG ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                </button>
            </header>

            <main className="flex-1 flex flex-col lg:flex-row overflow-hidden">
                {/* 3D */}
                <div className="h-[45vh] lg:h-auto lg:flex-1 min-w-0 relative bg-black flex-none">
                    <Canvas camera={{ position: [40, 60, 160], fov: 35, far: 3000 }}>
                        <color attach="background" args={[sceneBg]} />
                        <LabEnvironment variant="studio" />
                        <ambientLight intensity={0.6} />
                        <directionalLight position={[5, 8, 6]} intensity={1} />
                        <Scene ui={ui} sim={sim} tex={tex} onHover={setHovered} />
                        <OrbitControls makeDefault enablePan screenSpacePanning zoomToCursor />
                        <ZoomToPoint />
                        <AutoBatch />
                        <FitCamera view={VIEWS[viewId]} nonce={viewNonce} onUserMove={handleUserMove} />
                    </Canvas>
                    {hovered && (
                        <div className="absolute top-3 left-3 bg-slate-900/90 text-white px-3 py-1.5 rounded-full text-sm border border-slate-700 backdrop-blur-sm pointer-events-none">{hovered}</div>
                    )}
                    {busy && (
                        <div className="absolute top-3 right-3 bg-sky-600/90 text-white px-3 py-1.5 rounded-full text-sm font-semibold flex items-center gap-2 pointer-events-none">
                            <Loader2 className="w-4 h-4 animate-spin" /> {setupDone ? curFix.doing : cur.doing}
                        </div>
                    )}
                    <div className="absolute bottom-3 right-3 flex rounded-lg overflow-hidden border border-slate-700 bg-slate-900/90">
                        {viewButtons.map(([id, label]) => (
                            <button key={id} onClick={() => { userCam.current = true; goView(id); }}
                                className={`px-2.5 py-1.5 text-xs font-semibold transition-colors ${viewId === id ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Right panel */}
                <div className="w-full lg:w-[430px] bg-slate-900 border-l border-slate-800 flex-1 lg:flex-none min-h-0 overflow-y-auto p-4 lg:p-5 space-y-3">
                    <StepList steps={STEPS} step={step} onBack={goToStep} onAhead={jumpToStep} onRecord={toFixing} recordLabel="Varnish" />

                    {feedback && (
                        <div className={`rounded-lg border p-3 text-sm flex gap-2 ${feedback.ok ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-100' : 'bg-red-950/40 border-red-700/60 text-red-100'}`} aria-live="polite">
                            {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />}
                            <span>{feedback.text}</span>
                        </div>
                    )}

                    {!setupDone ? (
                        <>
                            <div className="bg-slate-800 rounded-lg border border-slate-700 p-3 space-y-2">
                                <p className="font-bold text-slate-100">Step {step + 1}. {cur.title}</p>
                                <p className="text-sm text-slate-300">{busy ? cur.doing : cur.text}</p>
                            </div>
                            {busy ? (
                                <p className="flex items-center justify-center gap-2 text-sm font-semibold text-sky-200 bg-sky-950/40 border border-sky-800/60 rounded-xl py-3">
                                    <Loader2 className="w-4 h-4 animate-spin" /> Watch the bench
                                </p>
                            ) : cur.id === 'smoke' ? (
                                <div className="space-y-2">
                                    {!smoke.done && !smoke.scorched && (
                                        <button onClick={toggleTurning}
                                            className={`w-full select-none text-white font-bold py-3 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 ${turning ? 'bg-slate-700 hover:bg-slate-600' : 'bg-amber-600 hover:bg-amber-500'}`}>
                                            {turning ? <><Square className="w-4 h-4" /> Stop turning</> : <><RotateCw className="w-4 h-4" /> Start turning the drum</>}
                                        </button>
                                    )}
                                    <div>
                                        <div className="flex justify-between text-xs text-slate-400 mb-1"><span>Evenly black all round</span><span>{Math.round(smoke.cover * 100)} %</span></div>
                                        <div className="h-2 rounded bg-slate-700 overflow-hidden"><div className="h-full bg-slate-200 transition-all" style={{ width: `${smoke.cover * 100}%` }} /></div>
                                    </div>
                                    {smoke.hot && (
                                        <p className="flex items-center gap-2 text-sm font-semibold text-amber-200 bg-amber-950/40 border border-amber-700/60 rounded-lg px-3 py-2">
                                            <Flame className="w-4 h-4" /> The paper over the flame is getting hot: keep the drum turning.
                                        </p>
                                    )}
                                    {smoke.scorched && (
                                        <button onClick={freshPaper} className="w-full bg-slate-700 hover:bg-slate-600 text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2">
                                            <RefreshCw className="w-4 h-4" /> Fresh paper, and smoke again
                                        </button>
                                    )}
                                    {smoke.done && (
                                        <button onClick={finishSmoking} className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2">
                                            <Play className="w-4 h-4 fill-current" /> Put the burner out and go on
                                        </button>
                                    )}
                                    {!smoke.started && !smoke.done && !smoke.scorched && (
                                        <p className="text-xs text-slate-400">You can also drag the drum itself up or down to turn it.</p>
                                    )}
                                </div>
                            ) : cur.choices ? (
                                <div className="space-y-2">
                                    {cur.choices.map(c => (
                                        <button key={c.label} onClick={() => choose(c)}
                                            className="w-full text-left rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 hover:border-sky-400/60 px-3 py-2.5 text-sm text-slate-100 transition-colors">
                                            {c.label}
                                        </button>
                                    ))}
                                </div>
                            ) : null}
                        </>
                    ) : !fixesDone ? (
                        <>
                            <div className="bg-slate-800 rounded-lg border border-slate-700 p-3 space-y-2">
                                <p className="font-bold text-slate-100">Fixing the record {fix + 1}/{FIXES.length}. {curFix.title}</p>
                                <p className="text-sm text-slate-300">{busy ? curFix.doing : curFix.text}</p>
                            </div>
                            {busy ? (
                                <p className="flex items-center justify-center gap-2 text-sm font-semibold text-sky-200 bg-sky-950/40 border border-sky-800/60 rounded-xl py-3">
                                    <Loader2 className="w-4 h-4 animate-spin" /> Watch the bench
                                </p>
                            ) : curFix.choices ? (
                                <div className="space-y-2">
                                    {curFix.choices.map(c => (
                                        <button key={c.label} onClick={() => chooseFix(c)}
                                            className="w-full text-left rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 hover:border-sky-400/60 px-3 py-2.5 text-sm text-slate-100 transition-colors">
                                            {c.label}
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <button onClick={doFix} className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2">
                                    <Play className="w-4 h-4 fill-current" /> {curFix.action}
                                </button>
                            )}
                        </>
                    ) : (
                        <>
                            <div className="rounded-lg border p-3 text-sm flex gap-2 bg-slate-800 border-slate-700 text-slate-200">
                                <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
                                <span>The record is fixed: varnished, dried and labelled, it can be kept and pasted in the record book.</span>
                            </div>
                            <button onClick={startAgain} className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-3 rounded-xl border border-slate-700 transition-all flex items-center justify-center gap-2">
                                <RefreshCw className="w-4 h-4" /> Start again with a new drum
                            </button>
                        </>
                    )}

                    <p className="text-[11px] text-slate-500 leading-snug flex gap-1.5">
                        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        GK Pal p. 441 and Fig. 58.16; CL Ghai pp. 313–314; AK Jain p. 70; Rashmi Ramanathan p. 238. The stand and burner follow Pal&apos;s figure and a maker&apos;s photographs; the flame, the smoke and the time a still drum takes to scorch are our own.
                    </p>
                </div>
            </main>
        </div>
    );
};
