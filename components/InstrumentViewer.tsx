import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { ArrowLeft, Sun, Moon } from 'lucide-react';
import { LabEnvironment } from './LabEnvironment';
import { ZoomToPoint } from './ZoomToPoint';
import { AutoBatch } from './AutoBatch';
import { DilutingPipette } from './DilutingPipette';
import { NeubauerChamber } from './NeubauerChamber';
import { KymographModel, KymographControls, useKymograph, type Kymo } from './Kymograph';
import { LangendorffApparatus } from './LangendorffApparatus';
import { DalesApparatus } from './DalesApparatus';
import { BPRecordingSetup, type PartHit } from './BPRecordingSetup';
import { SahliHaemoglobinometer } from './SahliHaemoglobinometer';
import { ESRTubes } from './ESRTubes';
import { instrumentById, type InstrumentId } from '../instruments';

// One screen for every instrument: a 3D model to turn and explore on the left (top on phones), and the
// instrument card on the right with its parts. Hover or tap a part, in the
// model or in the list, to highlight it and show its note.

const Model: React.FC<{ id: InstrumentId; active: string | null; onHover: (p: string | null) => void; onSelect: (p: string) => void; onSub: (hit: PartHit | null, clicked: boolean) => void; kymo: Kymo }> = ({ id, kymo, onSub, ...rest }) => {
    switch (id) {
        case 'rbc-pipette': return <DilutingPipette kind="rbc" {...rest} />;
        case 'wbc-pipette': return <DilutingPipette kind="wbc" {...rest} />;
        case 'neubauer-chamber': return <NeubauerChamber {...rest} />;
        case 'kymograph': return <KymographModel kymo={kymo} {...rest} />;
        case 'langendorff': return <LangendorffApparatus {...rest} />;
        case 'dales-apparatus': return <DalesApparatus {...rest} />;
        case 'bp-recording': return <BPRecordingSetup {...rest} onSub={onSub} />;
        case 'sahli': return <SahliHaemoglobinometer {...rest} />;
        case 'esr-tubes': return <ESRTubes {...rest} />;
    }
};

// A camera view: what to frame (centre, half-width, half-height) and the direction the camera looks from, so it
// can frame it on any screen shape
type View = { center: [number, number, number]; halfW: number; halfH: number; from: [number, number, number] };

// The whole model for each instrument (pipettes from the front, the chamber from above), plus close-up views of
// parts too small to see from there, which the camera flies to when that part is selected
const VIEWS: Record<InstrumentId, { all: View; closeUp?: Record<string, View> }> = {
    'rbc-pipette': { all: { center: [0.25, -1.0, 0], halfW: 5.9, halfH: 1.6, from: [0.2, 0.3, 1] } },
    'wbc-pipette': { all: { center: [0.25, -1.0, 0], halfW: 5.7, halfH: 1.6, from: [0.2, 0.3, 1] } },
    'neubauer-chamber': {
        all: { center: [0, -1, 0], halfW: 44, halfH: 21, from: [0.15, 1.3, 0.9] },
        closeUp: { grid: { center: [0, -0.1, 7.6], halfW: 1.7, halfH: 1.7, from: [0, 1, 0.3] } },
    },
    // Kymograph from the front right, a little above; close-ups of the paper and the writing point, the speed lever,
    // the clutch and the contact
    kymograph: {
        all: { center: [7, 25, 3], halfW: 21, halfH: 26, from: [0.4, 0.3, 1] },
        closeUp: {
            paper: { center: [0, 34.5, 7.5], halfW: 9, halfH: 8, from: [0.15, 0.1, 1] },
            stylus: { center: [1, 34.5, 7.5], halfW: 4, halfH: 3.5, from: [0.5, 0.25, 1] },
            speed: { center: [0, 14, 9.5], halfW: 4, halfH: 5.6, from: [0.05, 0.08, 1] },
            clutch: { center: [9.5, 13, 0], halfW: 4, halfH: 4, from: [1, 0.12, 0.1] },
            contact: { center: [-5.2, 22.6, -5.2], halfW: 6, halfH: 4.5, from: [-0.75, 0.45, -0.75] },
        },
    },
    // A tall apparatus (about 1.2 m): seen whole from the front, with a close-up for each group of parts
    'langendorff': {
        all: { center: [2, 59, 0], halfW: 34, halfH: 64, from: [0.35, 0.12, 1] },
        closeUp: {
            'reservoirs': { center: [0, 108, -4], halfW: 19, halfH: 13, from: [0.1, 0.1, 1] },
            'head-tubes': { center: [0, 103, -4], halfW: 10, halfH: 19, from: [0.15, 0.05, 1] },
            'y-piece': { center: [2, 76, -1], halfW: 9, halfH: 14, from: [0.2, 0.1, 1] },
            'bath': { center: [0, 50, 0], halfW: 17, halfH: 15, from: [0.4, 0.35, 1] },
            'inner-tubes': { center: [0, 52, 1], halfW: 15, halfH: 17, from: [0.2, 0.5, 1] },
            'coil': { center: [0, 44, -3], halfW: 8, halfH: 7, from: [0.3, 0.8, 1] },
            'heater': { center: [3, 43, 6], halfW: 9, halfH: 7, from: [0.5, 0.7, 1] },
            'stirrer': { center: [-8, 50, -2], halfW: 8, halfH: 8, from: [-0.5, 0.4, 1] },
            'probe': { center: [-9.6, 53, 4], halfW: 7, halfH: 12, from: [-0.5, 0.3, 1] },
            'control': { center: [3, 31, 16], halfW: 10, halfH: 7, from: [0.05, 0.05, 1] },
            'cannula': { center: [1, 22, 7], halfW: 8, halfH: 7, from: [0.25, -0.3, 1] },
            'thermometer': { center: [5, 22, 7], halfW: 9, halfH: 5, from: [0.1, 0.1, 1] },
            'manometer': { center: [-20, 23, 7], halfW: 7, halfH: 12, from: [-0.1, 0.05, 1] },
            'clip': { center: [-0.6, 18.6, 7], halfW: 3, halfH: 3, from: [0.1, 0.05, 1] },
            'pulleys': { center: [10, 14, 7], halfW: 19, halfH: 8, from: [0.1, 0.1, 1] },
            'lever': { center: [28, 21, 7], halfW: 12, halfH: 6, from: [0.1, 0.1, 1] },
            'holders': { center: [0, 70, -4], halfW: 18, halfH: 10, from: [0.1, 0.25, 1] },
        },
    },
    // Dale's apparatus from the front right, a little above; close-ups of the organ bath and what is around it
    'dales-apparatus': {
        all: { center: [-2, 27, 0], halfW: 22, halfH: 27, from: [0.35, 0.25, 1] },
        closeUp: {
            'organ': { center: [0.3, 33, 0], halfW: 5, halfH: 7, from: [0.15, 0.1, 1] },
            'airtube': { center: [-3, 40, 0], halfW: 8, halfH: 12, from: [0.15, 0.1, 1] },
            'outlet': { center: [0.5, 12, 0.5], halfW: 6, halfH: 10, from: [0.2, 0.15, 1] },
            'lever': { center: [-10, 42, 0], halfW: 16, halfH: 6, from: [0.1, 0.12, 1] },
            'heater': { center: [12, 25, 4], halfW: 8, halfH: 5, from: [0.4, 0.2, 1] },
            'stirrer': { center: [-10.5, 32, 5], halfW: 6, halfH: 13, from: [0.2, 0.1, 1] },
            'thermometer': { center: [9, 36, -5], halfW: 5, halfH: 11, from: [0.2, 0.1, 1] },
            'rods': { center: [0, 38, -6], halfW: 10, halfH: 18, from: [0.4, 0.2, 1] },
        },
    },
    // The BP and respiration set-up (Jain Fig. 69.1): the kymograph unit, the respirator on the floor and the operating
    // table, from the front right and above; close-ups of each part
    'bp-recording': {
        all: { center: [66, 70, 30], halfW: 172, halfH: 76, from: [0.25, 0.4, 1] },
        closeUp: {
            'large-cylinder': { center: [28, 114, 4], halfW: 16, halfH: 16, from: [0.3, 0.2, 1] },
            'small-cylinder': { center: [-62, 112, 2], halfW: 13, halfH: 17, from: [0.3, 0.2, 1] },
            'paper': { center: [-18, 115, 6], halfW: 54, halfH: 16, from: [0.1, 0.15, 1] },
            'sliding-bed': { center: [-62, 101, 3], halfW: 14, halfH: 9, from: [0.3, 0.35, 1] },
            'clamp': { center: [-62, 100.8, 7], halfW: 7, halfH: 5, from: [0.3, 0.25, 1] },
            'gearbox': { center: [28, 93, 8], halfW: 14, halfH: 9, from: [0.1, 0.12, 1] },
            'stand': { center: [-22, 62, 0], halfW: 70, halfH: 62, from: [0.3, 0.25, 1] },
            'manometer': { center: [47, 92, 16], halfW: 9, halfH: 17, from: [0.25, 0.1, 1] },
            'float': { center: [35, 106, 13], halfW: 15, halfH: 9, from: [0.25, 0.35, 1] },
            'plumb': { center: [40, 104, 14], halfW: 7, halfH: 8, from: [0.2, 0.1, 1] },
            'pressure-bottle': { center: [10, 88, 18], halfW: 36, halfH: 14, from: [0.15, 0.4, 1] },
            'pump-bulb': { center: [-26, 82, 26], halfW: 9, halfH: 22, from: [0.25, 0.1, 1] },
            'pressure-tube': { center: [76, 108, 20], halfW: 32, halfH: 16, from: [0.15, 0.3, 1] },
            'abscissograph': { center: [-8, 112, 14], halfW: 11, halfH: 17, from: [0.6, 0.2, 1] },
            'tambour': { center: [11, 120.5, 15], halfW: 10, halfH: 6, from: [0.35, 0.35, 1] },
            'markers': { center: [14, 100, 16], halfW: 12, halfH: 13, from: [0.35, 0.25, 1] },
            'respirator': { center: [-36, 44, 76], halfW: 52, halfH: 44, from: [0.25, 0.25, 1] },
            'tidal': { center: [-72, 58, 76], halfW: 20, halfH: 11, from: [0.15, 0.2, 1] },
            'operating-table': { center: [140, 66, 15], halfW: 76, halfH: 70, from: [0.2, 0.35, 1] },
            'uprights': { center: [140, 126, -6], halfW: 34, halfH: 26, from: [0.2, 0.3, 1] },
            'holder': { center: [195, 112, 6], halfW: 15, halfH: 11, from: [0.55, 0.4, 1] },
            'tray': { center: [84, 128, 0], halfW: 16, halfH: 14, from: [0.3, 0.45, 1] },
            'animal': { center: [138, 110, 15], halfW: 60, halfH: 22, from: [0.15, 0.6, 1] },
            'tracheal-cannula': { center: [167, 117, 15], halfW: 9, halfH: 6, from: [0.2, 0.6, 1] },
            'arterial-cannula': { center: [105, 115.5, 24], halfW: 8, halfH: 5, from: [0.15, 0.9, 1] },
            'venous-cannula': { center: [104, 114.8, 22.4], halfW: 8, halfH: 5, from: [0.15, 0.9, 1] },
        },
    },
    // Sahli's set (mm): the comparator with its tube, and the small parts lying in front of it
    'sahli': {
        all: { center: [-5, 55, 45], halfW: 135, halfH: 72, from: [0.3, 0.55, 1] },
        closeUp: {
            'comparator': { center: [0, 68, 5], halfW: 45, halfH: 72, from: [0.3, 0.2, 1] },
            'standards': { center: [0, 54, 12], halfW: 26, halfH: 34, from: [0.1, 0.05, 1] },
            'opal': { center: [0, 54, 12], halfW: 26, halfH: 34, from: [0.1, 0.05, 1] },
            'tube': { center: [0, 85, 12], halfW: 22, halfH: 56, from: [0.15, 0.05, 1] },
            'pipette': { center: [0, 3, 62], halfW: 62, halfH: 18, from: [0, 1.3, 0.6] },
            'tubing': { center: [70, 3, 34], halfW: 50, halfH: 32, from: [0.2, 1.3, 0.6] },
            'dropper': { center: [-100, 5, 38], halfW: 35, halfH: 14, from: [0.1, 1, 0.7] },
            'acid': { center: [-68, 32, -8], halfW: 28, halfH: 36, from: [0.1, 0.2, 1] },
        },
    },
    // ESR tubes (mm): the Westergren stand on the left, the Wintrobe stand on the right, small items in front
    'esr-tubes': {
        all: { center: [8, 165, 30], halfW: 285, halfH: 180, from: [0.15, 0.3, 1] },
        closeUp: {
            'westergren-tube': { center: [-150, 190, -15], halfW: 70, halfH: 165, from: [0.1, 0.1, 1] },
            'seats': { center: [-150, 42, -15], halfW: 90, halfH: 24, from: [0.1, 0.5, 1] },
            'top-bar': { center: [-150, 348, -15], halfW: 135, halfH: 24, from: [0.1, 0.25, 1] },
            'wintrobe-tube': { center: [160, 80, 0], halfW: 100, halfH: 62, from: [0.1, 0.15, 1] },
            'pcv-tube': { center: [115, 82, 0], halfW: 22, halfH: 62, from: [0.05, 0.05, 1] },
            'wintrobe-bar': { center: [160, 100, 0], halfW: 140, halfH: 40, from: [0.1, 0.4, 1] },
            'pasteur': { center: [-10, 4, 124], halfW: 120, halfH: 22, from: [0, 1, 0.7] },
            'citrate': { center: [0, 28, 94], halfW: 46, halfH: 34, from: [0.1, 0.25, 1] },
            'oxalate': { center: [0, 28, 94], halfW: 46, halfH: 34, from: [0.1, 0.25, 1] },
        },
    },
};

// Moves the camera to frame the current view: at once for the first view and when the canvas changes shape
// (e.g. a phone is turned), smoothly when flying to or from a close-up
const FitCamera: React.FC<{ id: InstrumentId; part: string | null }> = ({ id, part }) => {
    const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
    const aspect = useThree(s => s.size.width / s.size.height);
    const controls = useThree(s => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
    const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
    const placed = useRef(false);
    const closeUp = (part && VIEWS[id].closeUp?.[part]) || null;
    const view = closeUp ?? VIEWS[id].all;

    useEffect(() => {
        const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const dist = 1.15 * Math.max(view.halfH / t, view.halfW / (t * aspect));
        const target = new THREE.Vector3(...view.center);
        const pos = target.clone().add(new THREE.Vector3(...view.from).normalize().multiplyScalar(dist));
        if (!placed.current) {
            camera.position.copy(pos);
            camera.lookAt(target);
            if (controls) { controls.target.copy(target); controls.update(); placed.current = true; }
        } else {
            goal.current = { pos, target };
        }
    }, [view, aspect, camera, controls]);

    useFrame(() => {
        const g = goal.current;
        if (!g || !controls) return;
        camera.position.lerp(g.pos, 0.12);
        controls.target.lerp(g.target, 0.12);
        controls.update();
        if (camera.position.distanceTo(g.pos) < g.pos.distanceTo(g.target) * 0.002) goal.current = null;
    });
    return null;
};

const LIGHT_BG = '#CBD5E1';
const DARK_BG = '#2F3E46';

export const InstrumentViewer: React.FC<{ id: InstrumentId; onBack: () => void; onOpen: (view: string) => void }> = ({ id, onBack, onOpen }) => {
    const instrument = instrumentById(id);
    const [hovered, setHovered] = useState<string | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [sceneBg, setSceneBg] = useState(id === 'langendorff' ? DARK_BG : LIGHT_BG);   // the Langendorff apparatus reads best on the dark background
    const active = hovered ?? selected;
    const activePart = instrument.parts.find(p => p.id === active);
    // The piece within the part pointed at in the model (or last tapped), shown in brackets after the part's name
    const [hoverSub, setHoverSub] = useState<PartHit | null>(null);
    const [tapSub, setTapSub] = useState<PartHit | null>(null);
    const handleSub = useCallback((hit: PartHit | null, clicked: boolean) => {
        // Only when the piece pointed at changes, so the page is not redrawn on every movement of the mouse
        const same = (a: PartHit | null) => (a?.part ?? null) === (hit?.part ?? null) && (a?.sub ?? null) === (hit?.sub ?? null);
        if (clicked) setTapSub(t => (same(t) ? t : hit)); else setHoverSub(t => (same(t) ? t : hit));
    }, []);
    const shownSub = hovered ? (hoverSub?.part === hovered ? hoverSub.sub : null) : (tapSub?.part === selected ? tapSub.sub : null);
    const compare = instrument.compareWith && instrumentById(instrument.compareWith);
    const kymo = useKymograph();

    return (
        <div className="w-full h-[100dvh] bg-slate-950 flex flex-col overflow-hidden text-slate-200 font-sans">
            <header className="z-30 flex items-center justify-between p-4 bg-slate-900 border-b border-slate-800 gap-4 flex-none shadow-lg">
                <div className="flex items-center gap-3">
                    <button onClick={onBack} className="p-2 bg-slate-800 rounded-full shadow-md hover:bg-slate-700 transition-colors border border-slate-700">
                        <ArrowLeft className="w-5 h-5 sm:w-6 sm:h-6" />
                    </button>
                    <div>
                        <h1 className="text-base sm:text-xl font-bold tracking-tight leading-tight">{instrument.name}</h1>
                        <p className="text-xs text-slate-400">{instrument.alsoCalled}</p>
                    </div>
                </div>
                <button
                    onClick={() => setSceneBg(bg => bg === LIGHT_BG ? DARK_BG : LIGHT_BG)}
                    className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 border border-slate-700 transition-colors"
                    title="Toggle Canvas Background"
                >
                    {sceneBg === LIGHT_BG ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                </button>
            </header>

            <main className="flex-1 min-h-0 flex flex-col md:flex-row">
                {/* 3D model */}
                <div className="relative h-[42%] md:h-auto md:flex-1 flex-none">
                    {/* The style background shows while the model and its fonts are still loading */}
                    <Canvas camera={{ position: [3, 4, 14], fov: 35 }} style={{ background: sceneBg }} onPointerMissed={() => setSelected(null)}>
                        <color key={sceneBg} attach="background" args={[sceneBg]} />
                        <LabEnvironment variant="studio" />
                        <ambientLight intensity={0.6} />
                        <directionalLight position={[5, 8, 6]} intensity={1} />
                        <Model id={id} active={active} onHover={setHovered} onSelect={setSelected} onSub={handleSub} kymo={kymo} />
                        <OrbitControls makeDefault enablePan screenSpacePanning zoomToCursor />
                        <ZoomToPoint />
                        <AutoBatch />
                        <FitCamera id={id} part={selected} />
                    </Canvas>

                    {activePart ? (
                        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-4 py-1.5 bg-slate-900/90 backdrop-blur-md border border-blue-500/30 rounded-full shadow-lg whitespace-nowrap pointer-events-none">
                            <div className="text-blue-300 font-bold text-[11px] uppercase tracking-wider">{activePart.name}{shownSub && <span className="normal-case font-semibold text-blue-200"> ({shownSub})</span>}</div>
                        </div>
                    ) : (
                        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1.5 bg-slate-900/70 rounded-full text-[11px] text-slate-300 whitespace-nowrap pointer-events-none">
                            Drag to turn · two fingers to pan · tap a part
                        </div>
                    )}
                </div>

                {/* Instrument card */}
                <aside className="flex-1 md:flex-none md:w-96 min-h-0 overflow-y-auto bg-slate-900 border-t md:border-t-0 md:border-l border-slate-800 p-5 space-y-6 text-sm">
                    <p className="text-slate-300">{instrument.summary}</p>

                    {id === 'kymograph' && <KymographControls kymo={kymo} />}

                    <section>
                        <h2 className="text-[10px] font-bold uppercase text-slate-500 tracking-widest mb-2">Parts</h2>
                        <div className="grid grid-cols-2 gap-2">
                            {instrument.parts.map(p => (
                                <button key={p.id}
                                    onClick={() => setSelected(s => s === p.id ? null : p.id)}
                                    onMouseEnter={() => setHovered(p.id)} onMouseLeave={() => setHovered(null)}
                                    className={`text-left px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${active === p.id ? 'bg-blue-600/20 border-blue-500 text-blue-100' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'}`}
                                >{p.name}</button>
                            ))}
                        </div>
                    </section>

                    <div className="flex flex-col gap-2">
                        {compare && (
                            <button onClick={() => onOpen(`instrument-${compare.id}`)}
                                className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-3 rounded-xl border border-slate-700 transition-colors">
                                Compare with the {compare.name}
                            </button>
                        )}
                        {instrument.experiment && (
                            <button onClick={() => onOpen(instrument.experiment!.view)}
                                className="w-full bg-slate-800 hover:bg-slate-700 text-indigo-200 font-bold py-3 rounded-xl border border-indigo-500/40 transition-colors">
                                Open the {instrument.experiment.label} experiment
                            </button>
                        )}
                    </div>
                </aside>
            </main>
        </div>
    );
};
