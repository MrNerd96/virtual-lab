import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
    ArrowLeft, Activity, ListChecks, RefreshCw, Play, Square, Loader2, CheckCircle2, XCircle, FastForward, Eye, LineChart,
    Sun, Moon, Droplet, Wrench, Info,
} from 'lucide-react';
import { LabEnvironment } from './LabEnvironment';
import { ZoomToPoint } from './ZoomToPoint';
import { AutoBatch } from './AutoBatch';
import {
    BPRecordingSetup, type PartHit, SmokedRecord, newMotion, penS, WRITE_X, ABS_WRITE_X, BASELINE, CM_PER_MMHG, RESP_Y, RESP_AMP,
    TIME_Y, SIG_Y, MARK_DROP, type BPMotion, type BPLive,
} from './BPRecordingSetup';
import { FitCamera, StepList, type Choice, type View } from './perfusionShared';
import {
    newSim, stepSim, isResting, ACTIONS, GROUP_TITLE, GROUP_ICON, Chart, arrow, STEP,
    type Sim, type Action, type Group, type Sample, type Mark, type Values,
} from './reflexModel';
import { Quiz } from './Quiz';
import { questionSetFor } from '../questions';
import { instrumentById } from '../instruments';

// Recording of blood pressure and respiration in the dog, on the 3D set-up of AK Jain Fig. 69.1, following Jain Ch 69
// (printed pp. 329–341) with CL Ghai Expt 4-18 (pp. 345–348). The student arranges and checks the apparatus (Jain
// III-A), calibrates the paper (III-B), connects the manometer to the arterial cannula (III-E 3) and then records the
// effect of the variables, which are worked out by the reflex model in reflexModel.tsx. Preparing the animal (anaesthesia, fixing, dissection and cannulation) is not shown: it is summed up in
// one step, with the pages to read. The paper speed is our own.

const PAPER_V = 1.0;                       // cm/s
const S_PEN = penS(WRITE_X);               // all the writing points, once lined up
const S_ABS = penS(ABS_WRITE_X);
const WAIT_MS = 30000;                     // Jain p. 340: at least 30 s between procedures
const DARK_BG = '#2F3E46', LIGHT_BG = '#CBD5E1';
const smooth = (p: number) => (1 - Math.cos(Math.max(0, Math.min(1, p)) * Math.PI)) / 2;

const PART_NAMES: Record<string, string> = Object.fromEntries(instrumentById('bp-recording').parts.map(p => [p.id, p.name]));

// --- Camera views ---
type ViewId = 'whole' | 'paper' | 'pens' | 'manometer' | 'bottle' | 'respirator' | 'table' | 'cannula';
const VIEWS: Record<ViewId, View> = {
    whole: { center: [66, 70, 30], halfW: 172, halfH: 76, from: [0.25, 0.4, 1] },
    paper: { center: [-18, 113, 6], halfW: 56, halfH: 18, from: [0.1, 0.2, 1] },
    pens: { center: [12, 114, 12], halfW: 20, halfH: 13, from: [0.12, 0.15, 1] },
    manometer: { center: [45, 99, 16], halfW: 14, halfH: 17, from: [0.12, 0.1, 1] },
    bottle: { center: [-12, 84, 20], halfW: 24, halfH: 17, from: [0.15, 0.25, 1] },
    respirator: { center: [-36, 44, 76], halfW: 52, halfH: 44, from: [0.25, 0.25, 1] },
    table: { center: [140, 98, 18], halfW: 74, halfH: 34, from: [0.2, 0.5, 1] },
    cannula: { center: [105, 115.5, 24], halfW: 9, halfH: 5, from: [0.15, 0.9, 1] },
};
const RECORD_VIEWS: [ViewId, string][] = [['pens', 'Writing points'], ['manometer', 'Manometer'], ['paper', 'Paper'], ['whole', 'Whole set']];

// --- The set-up, in Jain's order (III-A, III-B, then connecting the manometer, III-E 3) ---
type StepId = 'paper' | 'align' | 'check' | 'fill' | 'leak' | 'respirator' | 'zero' | 'calibrate' | 'animal' | 'connect';
interface Step { id: StepId; name: string; title: string; text: string; view: ViewId; choices?: Choice[]; action?: string; done?: string; dur: number; doing: string }
const STEPS: Step[] = [
    {
        id: 'paper', name: 'Paper', title: 'Mount the smoked paper', view: 'paper', dur: 2800, doing: 'Mounting the paper…',
        text: 'A suitable length of smoked paper goes round the large (driving) cylinder and the small one. How is the loop kept taut so that it rolls smoothly?',
        choices: [
            { label: 'Slide the small cylinder\'s bed away from the large cylinder, and clamp it there', ok: true, say: 'Right. The small cylinder rolls passively on a sliding bed that can be clamped at any position; moved out, it takes up the slack (Jain p. 329).' },
            { label: 'Tighten the gears of the large cylinder', ok: false, say: 'The gears give the driving cylinder its different speeds; they do nothing to the tension of the paper. That is the work of the sliding bed of the small cylinder.' },
            { label: 'Paste the paper to both cylinders', ok: false, say: 'The paper must run round both cylinders as a free loop, rolling as the driving cylinder turns. The slack is taken up by moving the small cylinder on its sliding bed.' },
        ],
    },
    {
        id: 'align', name: 'Align', title: 'Line up the writing points', view: 'pens', dur: 2800, doing: 'Lining up the writing points…',
        text: 'The writing points of the manometer, the tambour, the time marker and the signal marker touch the paper. Why must they stand in one vertical line?',
        choices: [
            { label: 'So that what happens on each trace at the same moment lies one above the other', ok: true, say: 'Right. Jain lists it among the checks before starting (p. 331): only then can a change in blood pressure be read against the breathing, the signal and the time marks.' },
            { label: 'So that they all press equally hard on the paper', ok: false, say: 'How hard each one presses is set by its own lever (and the plumb, for the manometer). The line-up is about time: out of line, a signal would seem to come before or after the change it caused.' },
            { label: 'So that the soot wears off the paper evenly', ok: false, say: 'It has nothing to do with the paper. Out of line, the traces are shifted in time against each other, and a response cannot be timed against its signal.' },
        ],
    },
    {
        id: 'check', name: 'Check', title: 'Check the kymograph and the markers', view: 'pens', dur: 7000, doing: 'Running the paper…',
        action: 'Run the paper and test them',
        text: 'Before starting, check the working of the kymograph, the time marker, the signal marker and Marey\'s tambour (Jain III-A 1), with the paper set at the speed wanted.',
        done: 'The paper moves smoothly, the time marker marks every 5 s, the signal marker answers its key, and the tambour\'s lever rises when its membrane is pressed.',
    },
    {
        id: 'fill', name: 'Fill', title: 'Fill the pressure system', view: 'bottle', dur: 1800, doing: 'Filling the tubes…',
        text: 'Both rubber tubes on the outer limb of the manometer are filled, free of air, and clamped (Jain p. 332). What are they filled with?',
        choices: [
            { label: '3.8% sodium citrate, from the pressure bottle', ok: true, say: 'Right. It is isotonic, and an anticoagulant: the blood that meets it in the bulb of the cannula will not clot (Jain p. 329).' },
            { label: 'Distilled water', ok: false, say: 'Water is hypotonic: it would haemolyse the blood that meets it in the cannula, and it does nothing to stop clotting.' },
            { label: 'Normal saline', ok: false, say: 'Saline is isotonic but not an anticoagulant, so blood would clot in the cannula and block it. (Jain uses heparinised saline only with the electronic transducer.)' },
        ],
    },
    {
        id: 'leak', name: 'Leaks', title: 'Check for leaks', view: 'manometer', dur: 9500, doing: 'Pumping to 100 mmHg and watching…',
        text: 'Pressure is pumped into the closed system with the rubber bulb and the mercury is watched while the paper runs. What would show a leak?',
        choices: [
            { label: 'A steady fall of the mercury, and of the line it writes', ok: true, say: 'Right: a leak shows as a steady decline in the record (Jain p. 341). Watch: the system is pumped to 100 mmHg and closed.' },
            { label: 'Small regular waves on the line', ok: false, say: 'No artery is joined yet, so there can be no cardiac waves. A leak lets the pressure out, so the line falls steadily.' },
            { label: 'A line that stays level', ok: false, say: 'A level line means the system holds its pressure: no leak. A leak shows as a steady fall.' },
        ],
    },
    {
        id: 'respirator', name: 'Pump', title: 'Set the respiratory pump', view: 'respirator', dur: 4500, doing: 'Testing the respirator…',
        text: 'The respirator gives artificial respiration in an emergency. Its rate and stroke are set beforehand. What settings for a dog?',
        choices: [
            { label: '12–14 strokes a minute, 200 mL a stroke', ok: true, say: 'Right (Jain p. 331). The stroke is set with the handle, the pump is tried, and then kept ready for respiratory failure or depression.' },
            { label: '18–20 strokes a minute, 50 mL a stroke', ok: false, say: '50 mL is the tidal volume for a rabbit. For a dog Jain sets 200 mL a stroke, at 12–14 a minute.' },
            { label: '30 strokes a minute, 500 mL a stroke', ok: false, say: 'Far too much: it would overventilate the dog. Jain sets 12–14 a minute and 200 mL for a dog (cat 100 mL, rabbit 50 mL).' },
        ],
    },
    {
        id: 'zero', name: 'Zero', title: 'Set the zero and draw the zero line', view: 'manometer', dur: 6000, doing: 'Drawing the zero line…',
        text: 'With the pressure at zero, the movable scale is set and the paper run to draw the zero (base) line. Where is the zero of the scale set?',
        choices: [
            { label: 'Where the mercury stands at the same height in both limbs', ok: true, say: 'Right (Jain p. 329). Now the paper runs and the manometer\'s point draws the zero line.' },
            { label: 'At the bottom of the bend of the U-tube', ok: false, say: 'The scale reads the rise of the mercury from where it stands with no pressure in the system: the level at which the two limbs are equal.' },
            { label: 'At the top of the inner limb', ok: false, say: 'The zero is where the mercury stands at the same height in both limbs, with no pressure in the system.' },
        ],
    },
    {
        id: 'calibrate', name: 'Calibrate', title: 'Calibrate the paper', view: 'pens', dur: 1800, doing: 'Letting the pressure out…',
        text: 'Raise the pressure with the rubber pump 10 mmHg at a time, and take each step on the paper (Jain p. 331).',
        done: 'Each 10 mmHg lifted the writing point 5 mm: the mercury rises 5 mm in one limb and falls 5 mm in the other, so the float shows half the difference. Each 5 mm above the zero line is 10 mmHg.',
    },
    {
        id: 'animal', name: 'Animal', title: 'The animal is prepared', view: 'table', dur: 1200, doing: 'Preparing…', action: 'Continue',
        text: 'The dog is anaesthetised and fixed on its back on the Brodie operating table: the muzzle in the ring of the head holder, the jaws tied and the tongue pulled out, the forelimbs drawn back along the chest and all four legs tied to the cleats, the neck stretched out. The tracheal cannula is joined by a Y-piece to the tambour and to the respirator, both carotids and vagi are looped with ligatures, and the cannulas are in the femoral vein and artery. The tube to the manometer stays clamped. (The anaesthesia and dissection themselves are not shown: read Jain pp. 330–332.)',
        done: 'The dog is ready, its neck and groin covered with gauze soaked in Ringer. Next, join the manometer to the femoral artery.',
    },
    {
        id: 'connect', name: 'Connect', title: 'Join the manometer to the artery', view: 'manometer', dur: 7000, doing: 'Raising the pressure and opening the line…',
        text: 'Before the clamp on the tube to the arterial cannula is removed, the system is pumped up. To what pressure?',
        choices: [
            { label: 'Just above the expected systolic pressure: about 150 mmHg', ok: true, say: 'Right (Jain p. 332). Then the tube to the bottle is clamped for good, and the clamp on the arterial line removed: blood meets the citrate in the bulb of the cannula and the float swings with each beat.' },
            { label: 'Leave it at zero', ok: false, say: 'The arterial pressure would then be far higher: blood gushes into the cannula and tries to enter the rubber tubing of the manometer (Jain p. 332).' },
            { label: '300 mmHg, well above any arterial pressure', ok: false, say: 'Then the manometer\'s pressure is the higher one, and citrate runs into the artery (Jain p. 332).' },
        ],
    },
];
const stepIndex = (id: StepId) => STEPS.findIndex(s => s.id === id);
const CAL_STEPS = 10;   // 10 mmHg at a time, to 100 mmHg

// One-off variables get a short press of the signal key; held ones keep it down until released (Jain p. 340)
const held = (s: Sim) => s.occludeL || s.occludeR || s.asphyxia || s.distend > 0 || s.stimPeriph > 0 || s.stimCentral > 0 || s.thoracic > 0;

export const BPRecording3D: React.FC<{ onBack: () => void }> = ({ onBack }) => {
    const [quizOpen, setQuizOpen] = useState(false);
    const questionSet = questionSetFor('bp-respiration');
    const [mobileView, setMobileView] = useState<'3d' | 'graph'>('3d');
    const [sceneBg, setSceneBg] = useState(DARK_BG);
    const [hoverPart, setHoverPart] = useState<string | null>(null);
    const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
    const [hoverSub, setHoverSub] = useState<string | null>(null);   // the piece within the part pointed at
    const draggingRef = useRef(false);
    const handleSub = useCallback((hit: PartHit | null, clicked: boolean) => { if (!clicked && !draggingRef.current) setHoverSub(hit?.sub ?? null); }, []);
    const handlePart = useCallback((id: string | null) => {
        if (draggingRef.current) return;
        setHoverPart(id);
        setHoveredLabel(id ? PART_NAMES[id] ?? null : null);
    }, []);
    const noSelect = useCallback(() => { }, []);

    // --- Set-up ---
    const [step, setStep] = useState(0);
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(busy);
    busyRef.current = busy;
    const [cal, setCal] = useState(0);
    const setupDone = step >= STEPS.length;
    const stepRef = useRef(step);
    stepRef.current = step;
    const anim = useRef<{ id: StepId | 'clot'; t0: number } | null>(null);
    const timers = useRef<number[]>([]);
    const clearTimers = () => { timers.current.forEach(id => clearTimeout(id)); timers.current = []; };
    useEffect(() => () => clearTimers(), []);

    // --- Apparatus and record ---
    const motion = useRef<BPMotion>(newMotion());
    const record = useMemo(() => new SmokedRecord(), []);
    useEffect(() => () => record.dispose(), [record]);
    const live = useMemo<BPLive>(() => ({ motion, record }), [record]);
    const sysP = useRef(0);                 // pressure in the closed system, set by the pump
    const connected = useRef(false);        // the artery is open to the manometer
    const setupPaperUntil = useRef(0);      // during the set-up the paper runs for a while after some actions
    const calHold = useRef(0);              // pressure held while calibrating

    // --- Experiment ---
    const [paperOn, setPaperOn] = useState(false);
    const paperOnRef = useRef(paperOn);
    paperOnRef.current = paperOn;
    const [marks, setMarks] = useState<Mark[]>([]);
    const [rows, setRows] = useState<{ label: string; before: Values; after: Values; color: string }[]>([]);
    const [last, setLast] = useState<Action | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [clot, setClot] = useState<'none' | 'clotted' | 'clearing'>('none');
    const clotRef = useRef(clot);
    clotRef.current = clot;
    const [readout, setReadout] = useState({ map: 0, hr: 0, rr: 0, lost: 0 });
    const [flags, setFlags] = useState({ vagiCut: false, irreversible: false, resting: true });
    const simRef = useRef<Sim>(newSim());
    const dataRef = useRef<Sample[]>([]);
    const paperMs = useRef(0);
    const signalUntil = useRef(0);
    const lastStart = useRef(-Infinity);
    const pending = useRef<{ label: string; before: Values; color: string; at: number; until: number; lo: Values; hi: Values } | null>(null);
    const [, setTick] = useState(0);

    useEffect(() => {
        if (!notice) return;
        const id = setTimeout(() => setNotice(null), 6000);
        return () => clearTimeout(id);
    }, [notice]);

    // --- Camera ---
    const [viewId, setViewId] = useState<ViewId>('whole');
    const [viewNonce, setViewNonce] = useState(0);
    const goView = (id: ViewId) => { setViewId(id); setViewNonce(n => n + 1); };
    const userCam = useRef(false);
    const handleUserMove = useCallback(() => { userCam.current = true; }, []);
    const shot = (id: ViewId) => { if (!userCam.current) goView(id); };
    useEffect(() => {
        if (step === 0) return;
        if (!anim.current) goView(setupDone ? 'pens' : STEPS[step].view);
    }, [step, setupDone]);   // eslint-disable-line react-hooks/exhaustive-deps

    // The state of the apparatus once the steps before step i are done
    const applyDone = (i: number) => {
        const m = motion.current;
        m.paperVis = i > stepIndex('paper') ? 1 : 0;
        m.align = i > stepIndex('align') ? 1 : 0;
        m.respiratorOn = false;
        m.squeeze = 0;
        m.tidalSet = i > stepIndex('respirator') ? 1 : 0.2;
        m.animal = i > stepIndex('animal');
        m.bottleClamp = true;
        connected.current = i > stepIndex('connect');
        m.arteryClamp = !connected.current;
        m.junction = connected.current;
        sysP.current = connected.current ? 150 : 0;
        calHold.current = 0;
        setupPaperUntil.current = 0;
        if (i <= stepIndex('animal')) { simRef.current = newSim(); pending.current = null; }
    };

    // --- Set-up actions ---
    const runStep = (fb: { ok: boolean; text: string } | null) => {
        const st = STEPS[step];
        clearTimers();
        setFeedback(fb);
        setBusy(true);
        userCam.current = false;
        anim.current = { id: st.id, t0: performance.now() };
        const at = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); };
        if (st.id === 'connect') { at(0, () => shot('bottle')); at(3000, () => shot('manometer')); at(4300, () => shot('cannula')); }
        if (st.id === 'zero') at(1500, () => shot('pens'));
        if (st.id === 'leak') at(3600, () => shot('pens'));
        at(st.dur, () => {
            anim.current = null;
            setBusy(false);
            if (st.done && fb === null) setFeedback({ ok: true, text: st.done });
            applyDone(stepRef.current + 1);
            setStep(i => i + 1);
        });
    };
    const choose = (c: Choice) => {
        if (busy) return;
        if (!c.ok) { setFeedback({ ok: false, text: c.say }); return; }
        runStep({ ok: true, text: c.say });
    };
    // Calibration: each press of the bulb adds 10 mmHg and runs the paper a little
    const pump10 = () => {
        if (busy || cal >= CAL_STEPS) return;
        const n = cal + 1;
        setCal(n);
        motion.current.bottleClamp = false;
        calHold.current = n * 10;
        anim.current = { id: 'calibrate', t0: performance.now() };
        setupPaperUntil.current = performance.now() + 1600;
        if (n === CAL_STEPS) timers.current.push(window.setTimeout(() => { setFeedback(null); runStep(null); }, 1800));
    };
    const skipSetup = () => {
        clearTimers(); anim.current = null; setBusy(false); setFeedback(null);
        applyDone(STEPS.length);
        setStep(STEPS.length);
    };
    const jumpToStep = (i: number) => {
        if (i <= step) return;
        clearTimers(); anim.current = null; setBusy(false); setFeedback(null);
        applyDone(i);
        setCal(i > stepIndex('calibrate') ? CAL_STEPS : 0);
        setStep(i);
    };
    const goToStep = (i: number) => {
        if (i >= step) return;
        clearTimers(); anim.current = null; setBusy(false); setFeedback(null); setNotice(null);
        setPaperOn(false); setClot('none');
        applyDone(i);
        if (i <= stepIndex('calibrate')) setCal(0);
        setStep(i);
    };
    const newPreparation = () => {
        clearTimers(); anim.current = null; setBusy(false); setFeedback(null); setNotice(null);
        setPaperOn(false); setClot('none'); setMarks([]); setRows([]); setLast(null); setCal(0);
        dataRef.current = []; paperMs.current = 0;
        record.clear();
        motion.current = Object.assign(motion.current, newMotion());
        applyDone(0);
        setStep(0);
        goView('whole');
    };

    // --- Experiment actions ---
    const valuesOf = (s: Sim): Values => ({ map: Math.round(s.mapAvg), hr: Math.round(s.hrAvg), rr: Math.round(s.rrAvg) });
    const peakOf = (before: Values, lo: Values, hi: Values): Values => {
        const pick = (b: number, l: number, h: number) => (b - l >= h - b ? l : h);
        return { map: pick(before.map, lo.map, hi.map), hr: pick(before.hr, lo.hr, hi.hr), rr: pick(before.rr, lo.rr, hi.rr) };
    };
    const addMark = (text: string, color: string) => setMarks(prev => [...prev, { x: paperMs.current, text, color }]);
    const doAction = (a: Action) => {
        const s = simRef.current;
        if (!paperOn) return setNotice('Start the paper first, so that the response is recorded.');
        if (clot !== 'none') return setNotice('Clear the clot from the cannula first.');
        if (a.needsVagotomy && !s.vagiCut) return setNotice('Cut both vagi first.');
        const wasOn = a.toggle?.(s) ?? false;
        const starting = !a.toggle || !wasOn;
        if (starting && s.t - lastStart.current < WAIT_MS && !isResting(s)) {
            return setNotice('Wait at least 30 s, or until the resting BP and respiration are back, before the next procedure (Jain p. 340).');
        }
        const before = valuesOf(s);
        a.apply(s);
        const nowOn = a.toggle?.(s) ?? false;
        const text = a.toggle ? (nowOn ? a.label : `Release: ${a.label.replace(/^Cut |^Occlude /, '')}`) : a.label;
        addMark(text, a.color);
        if (!held(s)) signalUntil.current = performance.now() + 1200;   // a short press for a one-off
        setLast(a);
        if (starting) lastStart.current = s.t;
        if (!a.toggle || (!wasOn && nowOn)) pending.current = { label: a.label, before, color: a.color, at: s.t, until: (a.watch ?? 12) * 1000, lo: before, hi: before };
    };
    const startPaper = () => { setFeedback(null); setPaperOn(true); shot('pens'); };
    const freshSheet = () => { record.clear(); dataRef.current = []; paperMs.current = 0; setMarks([]); };
    const clotForms = () => {
        if (clot !== 'none') return;
        setClot('clotted');
        if (paperOn) addMark('Clot', '#f87171');
    };
    const clearClot = () => {
        if (clot !== 'clotted') return;
        setClot('clearing');
        anim.current = { id: 'clot', t0: performance.now() };
        goView('manometer');
        timers.current.push(window.setTimeout(() => shot('cannula'), 6600));
        timers.current.push(window.setTimeout(() => {
            anim.current = null;
            setClot('none');
            if (paperOnRef.current) addMark('Clot cleared', '#4ade80');
        }, 8200));
    };

    // --- The loop ---
    useEffect(() => {
        let raf = 0, lastT = Date.now(), carry = 0, uiAt = 0, nth = 0, clotP = 0;
        const loop = () => {
            const now = Date.now();
            const pnow = performance.now();
            carry += Math.min(400, now - lastT);
            lastT = now;
            const m = motion.current;
            const s = simRef.current;
            const st = stepRef.current;
            const done = st >= STEPS.length;
            const a = anim.current;
            const p = a ? (pnow - a.t0) / 1000 : 0;   // seconds into the current animation
            let setupPaper = pnow < setupPaperUntil.current;
            let respTest = 0;
            m.squeeze = 0;
            m.respiratorOn = false;
            // What each set-up step does to the apparatus
            if (a) {
                const pumpTo = (from: number, to: number, t0: number, t1: number) => {
                    if (p < t0) return;
                    const q = Math.min(1, (p - t0) / (t1 - t0));
                    sysP.current = from + (to - from) * smooth(q);
                    if (q < 1) m.squeeze = 0.5 - 0.5 * Math.cos(2 * Math.PI * (p - t0) * 1.6);
                };
                switch (a.id) {
                    case 'paper': m.paperVis = smooth(p / 2.4); break;
                    case 'align': m.align = smooth(p / 2.4); break;
                    case 'check':
                        setupPaper = p > 0.3 && p < 6.6;
                        if (p > 2 && p < 3.2) signalUntil.current = pnow + 50;
                        if (p > 3.8 && p < 5.6) respTest = Math.sin((p - 3.8) * Math.PI / 0.9);
                        break;
                    case 'leak':
                        m.bottleClamp = p > 3.3 && p < 8.3;
                        pumpTo(0, 100, 0.2, 3);
                        if (p > 8.3) sysP.current = 100 * (1 - smooth((p - 8.3) / 1));
                        setupPaper = p > 3.6 && p < 8.2;
                        break;
                    case 'respirator': m.tidalSet = 0.2 + 0.8 * smooth(p / 1.6); m.respiratorOn = p > 1.8 && p < 4.3; break;
                    case 'animal': m.animal = p > 0.25; break;
                    case 'zero': sysP.current = 0; setupPaper = p > 1.6 && p < 5.8; break;
                    case 'calibrate':
                        if (busyRef.current) { sysP.current = calHold.current * (1 - smooth(p / 1.5)); m.bottleClamp = false; }
                        else {
                            pumpTo(calHold.current - 10, calHold.current, 0, 0.6);
                        }
                        break;
                    case 'connect':
                        if (p < 3.3) { m.bottleClamp = false; pumpTo(0, 150, 0.4, 3); }
                        else m.bottleClamp = true;
                        if (p > 4.2) { m.arteryClamp = false; m.junction = true; connected.current = true; }
                        break;
                    case 'clot':
                        // Jain III-4: the artery clamped and the cannula out; the bottle tube opened and the pressure
                        // raised to 180–200 mmHg, which flushes the clot out; the cannula back, the pressure set again,
                        // the bottle tube clamped
                        connected.current = p > 7;
                        m.arteryClamp = p < 7;
                        m.junction = p > 7.1;
                        m.bottleClamp = p < 0.6 || p > 6.2;
                        if (p < 0.6) sysP.current = clotP;
                        else if (p < 3.2) pumpTo(clotP, 190, 0.6, 3.2);
                        else if (p < 4.6) sysP.current = 190;
                        else sysP.current = 190 - 40 * smooth((p - 4.6) / 1.4);
                        break;
                }
            }
            const paperRun = done ? paperOnRef.current : setupPaper;
            while (carry >= STEP) {
                carry -= STEP;
                if (st > stepIndex('animal')) stepSim(s, STEP);
                // The pressure the float shows: the artery's, damped by the mercury, once joined; else the system's
                const artery = s.map + (s.bp - s.map) * 0.38;
                let target = connected.current ? artery : sysP.current;
                if (connected.current && clotRef.current === 'clotted') { clotP += (s.map * 0.7 - clotP) * 0.002; target = clotP; }
                else clotP = target;
                m.mmHg += (target - m.mmHg) * (1 - Math.exp(-STEP / 90));
                m.resp = st > stepIndex('animal') ? s.resp : respTest;
                if (paperRun) {
                    m.paperPos += PAPER_V * STEP / 1000;
                    paperMs.current += STEP;
                    m.timeDown = paperMs.current % 5000 < 300;
                    m.signalDown = (done && held(s)) || pnow < signalUntil.current;
                    record.write('bp', S_PEN, m.paperPos, BASELINE + m.mmHg * CM_PER_MMHG);
                    record.write('resp', S_PEN, m.paperPos, RESP_Y + RESP_AMP * m.resp);
                    record.write('time', S_PEN, m.paperPos, TIME_Y - (m.timeDown ? MARK_DROP : 0));
                    record.write('signal', S_PEN, m.paperPos, SIG_Y - (m.signalDown ? MARK_DROP : 0));
                    record.rule(S_ABS, m.paperPos);
                    if (done && ++nth % 2 === 0) {
                        dataRef.current.push({ x: paperMs.current, bp: m.mmHg, resp: m.resp });
                        if (dataRef.current.length > 3200) dataRef.current.splice(0, 800);
                    }
                } else {
                    m.timeDown = false;
                    m.signalDown = pnow < signalUntil.current || (done && held(s));
                }
            }
            // Follow the response, then write down how far it went
            const pd = pending.current;
            if (pd) {
                const v = valuesOf(s);
                pd.lo = { map: Math.min(pd.lo.map, v.map), hr: Math.min(pd.lo.hr, v.hr), rr: Math.min(pd.lo.rr, v.rr) };
                pd.hi = { map: Math.max(pd.hi.map, v.map), hr: Math.max(pd.hi.hr, v.hr), rr: Math.max(pd.hi.rr, v.rr) };
                if (s.t - pd.at > pd.until) {
                    setRows(prev => [...prev, { label: pd.label, before: pd.before, after: peakOf(pd.before, pd.lo, pd.hi), color: pd.color }]);
                    pending.current = null;
                }
            }
            if (now - uiAt > 80) {
                uiAt = now;
                setReadout({ map: Math.round(s.mapAvg), hr: Math.round(s.hrAvg), rr: Math.round(s.rrAvg), lost: Math.round(s.lostFraction * 100) });
                setFlags({ vagiCut: s.vagiCut, irreversible: s.irreversible, resting: isResting(s) });
                setTick(n => (n + 1) % 1000000);
            }
            raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(raf);
    }, [record]);   // eslint-disable-line react-hooks/exhaustive-deps

    // --- Panel text ---
    const cur = STEPS[Math.min(step, STEPS.length - 1)];
    const viewButtons: [ViewId, string][] = setupDone ? RECORD_VIEWS : [['whole', 'Whole set'], [cur.view, 'This step']];
    const guidance = notice
        ?? (clot === 'clotted' ? 'The record has lost its pulse and is sinking: a clot is blocking the cannula. Clear it (Jain III-4).'
            : clot === 'clearing' ? 'The artery is clamped above the cannula and the cannula taken out. The bottle tube is opened and the pressure raised to 180–200 mmHg, which flushes the clot out; the cannula goes back, the pressure is set again and the bottle tube clamped.'
                : !paperOn ? (dataRef.current.length ? 'Paper stopped. Start it again to go on recording.' : 'The float swings with each beat. Start the paper and record the normal BP and respiration first.')
                    : flags.irreversible ? 'More than 40% of the blood volume has been lost: irreversible shock. No transfusion will restore the pressure.'
                        : last ? 'Watch the record settle. Signal the end of what is held, and wait at least 30 s before the next procedure.'
                            : 'The normal record: respiration above (expiration up), the BP with its cardiac waves on the Traube–Hering waves, the time marks below. Now change one variable at a time.');

    const statPill = (text: string, tone: string) => <span key={text} className={`px-2.5 py-1 rounded-full text-xs font-bold border ${tone}`}>{text}</span>;

    return (
        <div className="flex flex-col h-[100dvh] bg-slate-950 text-slate-100 font-sans relative">
            <header className="flex items-center justify-between px-4 lg:px-6 py-3 lg:py-4 bg-slate-900 border-b border-slate-800 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <button onClick={onBack} aria-label="Back" className="p-2 hover:bg-slate-800 rounded-lg text-slate-400"><ArrowLeft className="w-5 h-5" /></button>
                    <div className="min-w-0">
                        <h1 className="text-lg lg:text-xl font-bold bg-gradient-to-r from-sky-300 to-rose-300 bg-clip-text text-transparent truncate">Recording BP &amp; Respiration (3D)</h1>
                        <p className="text-slate-400 text-xs truncate">Mammalian / The dog: setting up, calibrating, and the effect of variables</p>
                    </div>
                </div>
                <button onClick={() => setSceneBg(b => (b === LIGHT_BG ? DARK_BG : LIGHT_BG))}
                    className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 border border-slate-700 transition-colors" title="Toggle Canvas Background">
                    {sceneBg === LIGHT_BG ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                </button>
            </header>

            <main className="flex-1 flex flex-col lg:flex-row overflow-hidden">
                <div className="lg:hidden flex bg-slate-800 border-b border-slate-700">
                    {([['3d', '3D View', Eye], ['graph', 'Record', LineChart]] as const).map(([id, label, Icon]) => (
                        <button key={id} onClick={() => setMobileView(id)}
                            className={`flex-1 py-2.5 px-4 flex items-center justify-center gap-2 font-medium transition-all ${mobileView === id
                                ? 'bg-slate-900 text-sky-300 border-b-2 border-sky-400' : 'text-slate-400 hover:text-slate-200'}`}>
                            <Icon className="w-4 h-4" /><span>{label}</span>
                        </button>
                    ))}
                </div>

                {/* 3D */}
                <div className={`flex-1 min-w-0 relative bg-black min-h-[260px] ${mobileView === 'graph' ? 'hidden lg:flex' : 'flex'}`}
                    onPointerDown={() => { draggingRef.current = true; setHoveredLabel(null); setHoverPart(null); }}
                    onPointerUp={() => { draggingRef.current = false; }}
                    onPointerLeave={() => { draggingRef.current = false; }}>
                    <Canvas camera={{ position: [60, 160, 380], fov: 35, far: 3000 }}>
                        <color attach="background" args={[sceneBg]} />
                        <LabEnvironment variant="studio" />
                        <ambientLight intensity={0.6} />
                        <directionalLight position={[5, 8, 6]} intensity={1} />
                        <BPRecordingSetup active={hoverPart} onHover={handlePart} onSelect={noSelect} onSub={handleSub} live={live} />
                        <OrbitControls makeDefault enablePan screenSpacePanning zoomToCursor />
                        <ZoomToPoint />
                        <AutoBatch />
                        <FitCamera view={VIEWS[viewId]} nonce={viewNonce} onUserMove={handleUserMove} />
                    </Canvas>

                    {hoveredLabel && (
                        <div className="absolute top-3 left-3 bg-slate-900/90 text-white px-3 py-1.5 rounded-full text-sm border border-slate-700 backdrop-blur-sm pointer-events-none">{hoveredLabel}{hoverSub && <span className="text-slate-300"> ({hoverSub})</span>}</div>
                    )}
                    {busy && (
                        <div className="absolute top-3 right-3 bg-sky-600/90 text-white px-3 py-1.5 rounded-full text-sm font-semibold flex items-center gap-2 pointer-events-none">
                            <Loader2 className="w-4 h-4 animate-spin" /> {cur.doing}
                        </div>
                    )}
                    <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-end justify-between gap-2 pointer-events-none">
                        <div className="flex flex-wrap gap-1.5">
                            {step > stepIndex('fill') && (
                                <span className="px-2.5 py-1 rounded-full text-xs font-bold border bg-slate-900/90 text-emerald-300 border-emerald-500/60">
                                    Manometer {Math.round(motion.current.mmHg)} mmHg
                                </span>
                            )}
                            {setupDone && paperOn && (
                                <span className="px-2.5 py-1 rounded-full text-xs font-bold border bg-slate-900/90 text-rose-300 border-rose-500/60">● Paper running</span>
                            )}
                        </div>
                        <div className="flex rounded-lg overflow-hidden border border-slate-700 bg-slate-900/90 pointer-events-auto">
                            {viewButtons.map(([id, label]) => (
                                <button key={label} onClick={() => { userCam.current = true; goView(id); }}
                                    className={`px-2.5 py-1.5 text-xs font-semibold transition-colors ${viewId === id ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Right panel */}
                <div className="w-full lg:w-[450px] bg-slate-900 border-l border-slate-800 flex flex-col flex-1 lg:flex-none min-h-0">
                    {setupDone && (
                        <div className={`h-[42vh] flex-none lg:h-auto lg:flex-1 p-3 lg:p-4 lg:min-h-0 flex-col border-b border-slate-800 ${mobileView === '3d' ? 'hidden lg:flex' : 'flex'}`}>
                            <h3 className="text-slate-400 text-sm font-bold uppercase tracking-wider">The record</h3>
                            <p className="text-[11px] text-slate-500 leading-snug mb-2">The last minute of the smoked paper, redrawn. Mercury damps the pulse: the waves look 15–20 mmHg high, though the real pulse pressure is 30–50.</p>
                            <div className="flex-1 bg-slate-950 rounded-lg border border-slate-800 overflow-hidden relative min-h-[170px]">
                                <Chart data={dataRef.current} marks={marks} paperT={paperMs.current} damped />
                            </div>
                            <div className="flex flex-wrap gap-1.5 mt-2">
                                {statPill(`Mean BP ${readout.map} mmHg`, 'bg-emerald-950/50 text-emerald-300 border-emerald-600/50')}
                                {statPill(`HR ${readout.hr}/min`, 'bg-rose-950/50 text-rose-300 border-rose-600/50')}
                                {statPill(`Respiration ${readout.rr}/min`, 'bg-sky-950/50 text-sky-300 border-sky-600/50')}
                                {readout.lost > 0 && statPill(`Blood lost ${readout.lost}%`, 'bg-red-950/50 text-red-300 border-red-600/50')}
                            </div>
                        </div>
                    )}

                    <div className={`p-4 lg:p-5 bg-slate-900 z-10 space-y-3 overflow-y-auto ${setupDone ? 'lg:max-h-[58%]' : 'flex-1'}`}>
                        <StepList steps={STEPS} step={step} onBack={goToStep} onAhead={jumpToStep} onRecord={skipSetup} />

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
                                        <Loader2 className="w-4 h-4 animate-spin" /> Watch the apparatus
                                    </p>
                                ) : cur.id === 'calibrate' ? (
                                    <div className="space-y-2">
                                        <button onClick={pump10} disabled={cal >= CAL_STEPS}
                                            className="w-full bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold py-3 rounded-xl shadow-lg transition-all">
                                            Squeeze the bulb: +10 mmHg
                                        </button>
                                        <div className="flex gap-1" aria-label="Calibration steps">
                                            {Array.from({ length: CAL_STEPS }, (_, i) => (
                                                <div key={i} className={`flex-1 h-2 rounded ${i < cal ? 'bg-sky-400' : 'bg-slate-700'}`} />
                                            ))}
                                        </div>
                                        <p className="text-xs text-slate-400">{cal * 10} mmHg: the writing point is {(cal * 0.5).toFixed(1)} cm above the zero line.</p>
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
                                ) : (
                                    <button onClick={() => runStep(null)}
                                        className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2">
                                        <Play className="w-4 h-4 fill-current" /> {cur.action}
                                    </button>
                                )}
                                <button onClick={skipSetup}
                                    className="w-full bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-2.5 rounded-xl text-sm transition-all border border-slate-700 flex items-center justify-center gap-2">
                                    <FastForward className="w-4 h-4" /> Skip to recording
                                </button>
                            </>
                        ) : (
                            <>
                                <div className={`rounded-lg border p-3 text-sm flex gap-2 ${notice ? 'bg-amber-950/40 border-amber-600/50 text-amber-200' : 'bg-slate-800 border-slate-700 text-slate-200'}`} aria-live="polite">
                                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" /><span>{guidance}</span>
                                </div>

                                <div className="flex gap-2">
                                    {!paperOn ? (
                                        <button onClick={startPaper} className="flex-1 bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2">
                                            <Play className="w-5 h-5" /> Start the paper
                                        </button>
                                    ) : (
                                        <button onClick={() => setPaperOn(false)} className="flex-1 bg-slate-700 hover:bg-slate-600 text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2">
                                            <Square className="w-5 h-5" /> Stop the paper
                                        </button>
                                    )}
                                    <button onClick={freshSheet} disabled={paperOn}
                                        className="px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 rounded-xl transition-all border border-slate-700 flex items-center justify-center gap-2 disabled:opacity-40" title="Fresh smoked paper">
                                        <RefreshCw className="w-4 h-4" /> New sheet
                                    </button>
                                </div>

                                {(['carotid', 'vagus', 'drug', 'other'] as Group[]).map(g => (
                                    <div key={g}>
                                        <label className="text-xs font-bold text-slate-400 uppercase flex items-center gap-2 mb-2">{GROUP_ICON[g]} {GROUP_TITLE[g]}</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            {ACTIONS.filter(a => a.group === g).map(a => {
                                                const on = a.toggle?.(simRef.current) ?? false;
                                                const blocked = (a.needsVagotomy && !flags.vagiCut) || !paperOn || clot !== 'none';
                                                return (
                                                    <button key={a.id} onClick={() => doAction(a)} aria-disabled={blocked} title={a.sub}
                                                        className={`text-left rounded-lg border px-3 py-2 transition-all ${on ? 'bg-slate-700' : 'bg-slate-800 hover:bg-slate-700'} ${blocked && !on ? 'opacity-40' : ''}`}
                                                        style={{ borderColor: on ? a.color : '#334155' }}>
                                                        <span className="block text-[13px] font-bold leading-tight" style={{ color: a.color }}>{on ? `Release: ${a.label}` : a.label}</span>
                                                        <span className="block text-[11px] text-slate-400 leading-tight">{a.sub}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}

                                {last && (
                                    <div className="bg-slate-800 rounded-lg border border-slate-700 p-3 text-sm space-y-1.5">
                                        <p className="font-bold text-slate-100">{last.label}</p>
                                        <p className="text-slate-200"><span className="text-slate-400">Seen: </span>{last.seen}</p>
                                        <p className="text-slate-200"><span className="text-slate-400">Why: </span>{last.why}</p>
                                        <p className="text-[11px] text-slate-500">{last.source}</p>
                                    </div>
                                )}

                                {/* A clot in the arterial cannula (Jain III-4) */}
                                <div>
                                    <label className="text-xs font-bold text-slate-400 uppercase flex items-center gap-2 mb-2"><Wrench className="w-4 h-4 text-amber-300" /> Trouble</label>
                                    {clot === 'none' ? (
                                        <button onClick={clotForms} className="w-full text-left rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2">
                                            <span className="block text-[13px] font-bold text-amber-300">A clot forms in the cannula</span>
                                            <span className="block text-[11px] text-slate-400">See how it shows on the record, and clear it</span>
                                        </button>
                                    ) : (
                                        <button onClick={clearClot} disabled={clot === 'clearing'}
                                            className="w-full text-left rounded-lg border border-amber-600/60 bg-amber-950/40 hover:bg-amber-900/40 px-3 py-2 disabled:opacity-60">
                                            <span className="block text-[13px] font-bold text-amber-200">{clot === 'clearing' ? 'Clearing the clot…' : 'Clear the clot'}</span>
                                            <span className="block text-[11px] text-slate-400">Flush it out with 180–200 mmHg from the pressure bottle</span>
                                        </button>
                                    )}
                                </div>

                                {rows.length > 0 && (
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <label className="text-xs font-bold text-slate-400 uppercase flex items-center gap-2"><Droplet className="w-4 h-4 text-emerald-400" /> Results</label>
                                            <button onClick={() => setRows([])} className="text-xs text-slate-400 hover:text-slate-200 underline">Clear</button>
                                        </div>
                                        <div className="overflow-x-auto rounded-lg border border-slate-700">
                                            <table className="w-full text-xs">
                                                <thead className="bg-slate-800 text-slate-400">
                                                    <tr>
                                                        <th className="text-left font-semibold px-2 py-1.5">Variable</th>
                                                        <th className="text-right font-semibold px-2 py-1.5">BP (mmHg)</th>
                                                        <th className="text-right font-semibold px-2 py-1.5">HR (/min)</th>
                                                        <th className="text-right font-semibold px-2 py-1.5">Resp (/min)</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {rows.map((r, i) => (
                                                        <tr key={`${r.label}-${i}`} className="border-t border-slate-800">
                                                            <td className="px-2 py-1.5" style={{ color: r.color }}>{r.label}</td>
                                                            <td className="px-2 py-1.5 text-right font-mono text-slate-200 whitespace-nowrap">{r.before.map} → {r.after.map} {arrow(r.before.map, r.after.map)}</td>
                                                            <td className="px-2 py-1.5 text-right font-mono text-slate-200 whitespace-nowrap">{r.before.hr} → {r.after.hr} {arrow(r.before.hr, r.after.hr)}</td>
                                                            <td className="px-2 py-1.5 text-right font-mono text-slate-200 whitespace-nowrap">{r.before.rr} → {r.after.rr} {arrow(r.before.rr, r.after.rr)}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                <button onClick={newPreparation}
                                    className="w-full bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-2.5 rounded-xl text-sm transition-all border border-slate-700 flex items-center justify-center gap-2">
                                    <RefreshCw className="w-4 h-4" /> Set up again
                                </button>
                            </>
                        )}

                        {questionSet && (
                            <button onClick={() => setQuizOpen(true)}
                                className="w-full bg-slate-800 hover:bg-slate-700 text-indigo-200 font-bold py-3 rounded-xl transition-all border border-indigo-500/40 flex items-center justify-center gap-2">
                                <ListChecks className="w-4 h-4" /> Test yourself (MCQs)
                            </button>
                        )}
                        <p className="text-[11px] text-slate-500 leading-snug flex gap-1.5">
                            <Activity className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            Set-up and calibration follow AK Jain Ch 69 (pp. 329–332, 340–341); the responses are worked out by a model of
                            the reflex arcs, with the dog&apos;s resting values. The paper speed is our own.
                        </p>
                    </div>
                </div>
            </main>
            {quizOpen && questionSet && <Quiz set={questionSet} onClose={() => setQuizOpen(false)} />}
        </div>
    );
};
