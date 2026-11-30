import React from 'react';
import { Syringe, Scissors, Wind, CircleDot } from 'lucide-react';

// The reflex model behind the "Recording BP & Respiration (3D)" practical: the record of blood pressure and
// respiration, and the effect of variables on it, worked out from the reflex arcs instead of from an animal. (It was
// first written for a separate "BP & Respiration: the Reflexes" practical, since removed; its MCQ set is still
// 'bp-respiration'.) The numbers are the dog's, as in
// AK Jain Ch 69 (printed pp. 329–341) and CL Ghai Expt 4-18 (pp. 345–348), whose records this follows:
// mean BP 130–140 mmHg, heart rate about 120/min, respiration 18–20/min.
// Nothing here is a protocol: the student changes one variable at a time and reads the reflex off the arc and the
// record. The sizes of the changes are our own, chosen to match the direction and the rough magnitude of the
// tracings in the two books.

// --- Resting values (Jain, p. 341) ---
export const HR_REST = 120;          // beats a minute
const SV_REST = 60;           // mL
export const MAP_REST = 130;         // mmHg
export const RR_REST = 18;           // breaths a minute
const PCO2_REST = 40, PO2_REST = 95;
const K_MAP = MAP_REST / (HR_REST * SV_REST);   // CO x TPR -> mean pressure
// The heart's own rhythm, and how far the sympathetic and vagal outflows move it. At rest both outflows sit at
// half their range, which lands the rate on 120: the vagal restraint is the vagal tone.
const HR_INTRINSIC = 168, SYM_HR = 60, VAG_HR = 150;

export const STEP = 20;              // ms of simulated time per step
const WINDOW_MS = 60000;      // the last minute of the record
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
// Saturating curve for receptor firing: 0 below the threshold, 1 when fully loaded
const sigm = (x: number) => 1 / (1 + Math.exp(-x));

// --- The state of the preparation ---

export interface Sim {
    t: number;
    // Slow variables
    map: number;            // mean arterial pressure, mmHg
    hr: number;             // beats a minute
    contract: number;       // contractility, 1 = normal
    tpr: number;            // total peripheral resistance, 1 = normal
    volume: number;         // blood volume, 1 = normal
    pco2: number;
    po2: number;
    rr: number;             // breaths a minute
    depth: number;          // tidal volume, 1 = normal
    // Phases
    beat: number;           // cardiac cycle, in cycles
    breath: number;         // respiratory cycle, in cycles
    mayer: number;          // vasomotor (Mayer) wave, in cycles
    // Reflex traffic, 0..1, kept for the diagram
    baroCarotid: number;
    baroAortic: number;
    chemo: number;
    sym: number;            // sympathetic outflow
    vagal: number;          // vagal outflow to the heart
    respDrive: number;      // drive to the respiratory muscles
    // What is written on the paper
    bp: number;             // instantaneous arterial pressure
    resp: number;           // respiration trace, expiration upward (Jain)
    // Readings as a student takes them off the record: the middle of the respiratory swings
    mapAvg: number; hrAvg: number; rrAvg: number;
    // Standing conditions
    occludeL: boolean; occludeR: boolean;
    distend: number;        // seconds left of carotid sinus distension
    vagiCut: boolean;
    stimPeriph: number;     // seconds left of stimulating the peripheral end
    stimCentral: number;    // seconds left of stimulating the central end
    atropine: number;       // minutes of atropine left
    adrenaline: number; noradrenaline: number; ach: number;   // seconds of drug action left
    asphyxia: boolean; asphyxiaT: number;
    thoracic: number;       // seconds left of raised intrathoracic pressure
    lostFraction: number;   // of the blood volume
    irreversible: boolean;
    pooled: number;         // blood dammed up while the heart is held still
}

export const newSim = (): Sim => ({
    t: 0,
    map: MAP_REST, hr: HR_REST, contract: 1, tpr: 1, volume: 1, pco2: PCO2_REST, po2: PO2_REST, rr: RR_REST, depth: 1,
    beat: 0, breath: 0, mayer: 0,
    baroCarotid: 0.5, baroAortic: 0.5, chemo: 0, sym: 0.5, vagal: 0.5, respDrive: 0.5,
    bp: MAP_REST, resp: 0, mapAvg: MAP_REST, hrAvg: HR_REST, rrAvg: RR_REST,
    occludeL: false, occludeR: false, distend: 0, vagiCut: false, stimPeriph: 0, stimCentral: 0,
    atropine: 0, adrenaline: 0, noradrenaline: 0, ach: 0,
    asphyxia: false, asphyxiaT: 0, thoracic: 0, lostFraction: 0, irreversible: false, pooled: 0,
});

export const isResting = (s: Sim) =>
    !s.occludeL && !s.occludeR && !s.vagiCut && !s.asphyxia && s.distend <= 0 && s.stimPeriph <= 0 && s.stimCentral <= 0 &&
    s.atropine <= 0 && s.adrenaline <= 0 && s.noradrenaline <= 0 && s.ach <= 0 && s.thoracic <= 0 && s.lostFraction < 0.01 &&
    Math.abs(s.map - MAP_REST) < 6 && Math.abs(s.hr - HR_REST) < 6;

// One step of the reflex loop
export function stepSim(s: Sim, dt: number) {
    const sec = dt / 1000;
    s.t += dt;

    // --- Timers ---
    const run = (v: number) => Math.max(0, v - sec);
    s.distend = run(s.distend); s.stimPeriph = run(s.stimPeriph); s.stimCentral = run(s.stimCentral);
    s.adrenaline = run(s.adrenaline); s.noradrenaline = run(s.noradrenaline); s.ach = run(s.ach);
    s.thoracic = run(s.thoracic); s.atropine = run(s.atropine);

    // --- Blood gases ---
    if (s.asphyxia) {
        // With the airway closed the carbon dioxide climbs and the oxygen falls over a minute or two
        s.asphyxiaT += sec;
        s.pco2 = Math.min(85, s.pco2 + 0.33 * sec);
        s.po2 = Math.max(25, s.po2 - 0.75 * sec);
    } else {
        s.asphyxiaT = 0;
        // Washed out by breathing: the more air moved, the faster, and hyperventilation blows the PCO₂ down
        const vent = (s.rr / RR_REST) * s.depth;
        s.pco2 += (PCO2_REST - 12 * (vent - 1) - s.pco2) * clamp01(sec * 0.35 * vent);
        s.po2 += (PO2_REST - s.po2) * clamp01(sec * 0.6 * vent);
    }

    // --- Receptors ---
    // The carotid sinus senses the pressure reaching it. A clamp on the artery drops that pressure; distending the
    // sinus from inside makes it read high.
    // Each sinus is taken on its own and the two are averaged, so clamping one artery silences only that one.
    // The receptors sit at half their range at the resting pressure, so they can signal a rise or a fall alike.
    const sinusP = (occluded: boolean) => (s.distend > 0 ? 190 : occluded ? 38 : s.map);
    s.baroCarotid = 0.5 * (sigm((sinusP(s.occludeL) - MAP_REST) / 34) + sigm((sinusP(s.occludeR) - MAP_REST) / 34));
    // The aortic baroreceptors send their fibres in the vagus (the aortic depressor nerve), so cutting the vagi
    // takes them out of the loop as well (Ghai, p. 346). A cut nerve carries nothing, which is the same as no
    // deviation from the resting discharge: 0.5.
    s.baroAortic = s.vagiCut ? 0.5 : sigm((s.map - MAP_REST) / 34);
    const baro = 0.62 * s.baroCarotid + 0.38 * s.baroAortic;
    s.chemo = clamp01((s.pco2 - 42) / 26) + clamp01((72 - s.po2) / 40);

    // --- Medullary centres ---
    // Mayer waves: when the pressure is so low that the baroreceptors fall silent, the vasomotor centre swings
    // rhythmically every 20–40 s (Jain, p. 340)
    s.mayer += sec / 26;
    const mayerGain = clamp01((60 - s.map) / 25) * 0.35;
    const mayerTerm = mayerGain * Math.sin(2 * Math.PI * s.mayer);

    // Late in asphyxia carbon dioxide depresses the vasomotor centre and excites the cardiac vagal centre
    const late = s.asphyxia ? clamp01((s.asphyxiaT - 150) / 70) : 0;
    // While the vagi are intact, the aortic and cardiac receptors put a brake on any large rise: this is why
    // carotid occlusion lifts the pressure only moderately, and why the same occlusion after vagotomy can send it
    // above 300 mmHg, which Jain calls neurogenic hypertension (Jain, p. 335; Ghai, p. 347).
    const brake = s.vagiCut ? 0 : clamp01((s.map - 150) / 55);
    let sym = clamp01(0.5 + 0.7 * (0.5 - baro) + 0.3 * s.chemo * (1 - late) - 0.45 * late - 0.3 * brake + mayerTerm);
    let vagal = clamp01(0.5 + 0.8 * (baro - 0.5) - 0.25 * s.chemo * (1 - late) + 0.4 * late);
    if (s.stimCentral > 0) sym = clamp01(sym + 0.06);      // afferents: a slight pressor effect (Jain, p. 338)
    // What actually reaches the SA node. Atropine holds the muscarinic receptors; a cut vagus carries nothing
    // unless its cardiac end is being stimulated.
    const vagalEff = s.atropine > 0 ? 0 : s.vagiCut ? (s.stimPeriph > 0 ? 1 : 0) : vagal;
    s.sym = sym; s.vagal = vagal;

    // The respiratory centre. Carbon dioxide is its main drive; a high arterial pressure depresses it reflexly
    // through the aortic (vagal) afferents, which is why adrenaline causes apnoea and why that apnoea goes after
    // the vagi are cut (Jain, p. 333).
    let respDrive = clamp01(0.5 + 1.5 * s.chemo - 1.5 * (s.baroAortic - 0.5) - 0.35 * (s.baroCarotid - 0.5));
    if (s.stimCentral > 0) respDrive = 0;                  // Hering–Breuer afferents: respiration stops (Ghai, p. 348)
    respDrive *= 1 - late;                                 // the late, depressant effect of a very high PCO₂
    s.respDrive = respDrive;

    // --- Heart and vessels ---
    // The vagus holds the rate well below the heart's own rhythm, so cutting it, or blocking it with atropine,
    // lets the rate go up: that resting restraint is the vagal tone (Ghai, p. 347).
    let hrT = HR_INTRINSIC + SYM_HR * sym - VAG_HR * vagalEff;
    let tprT = 0.25 + 1.5 * sym;
    let contractT = 0.75 + 0.5 * sym;
    if (s.distend > 0) { hrT = 60; tprT = 0.72; contractT = 0.85; }   // the sinus stretched hard: a strong reflex

    // Drugs, from the two books
    if (s.adrenaline > 0) {
        // The first seconds show the small dip, from β₂ dilatation, before the rise from the larger output
        const dip = s.adrenaline > 11.5;
        const p = clamp01(s.adrenaline / 12);
        hrT += (dip ? 25 : 70) * p; contractT += (dip ? 0.2 : 0.5) * p;
        tprT += (dip ? -0.55 : 0.32) * p;
    }
    if (s.noradrenaline > 0) { const p = clamp01(s.noradrenaline / 16); tprT += 1.25 * p; contractT += 0.2 * p; }
    // Acetylcholine acts straight on the node and the vessels, and overrides what the reflexes are asking for
    if (s.ach > 0 && s.atropine <= 0) {
        const p = clamp01(s.ach / 8);
        hrT = Math.min(hrT, HR_INTRINSIC - 125 * p); tprT -= 0.5 * p; contractT -= 0.35 * p;
    }

    // Irreversible shock: the heart and vessels stop responding (Jain, pp. 338–340)
    if (s.irreversible) { contractT *= 0.32; tprT = 1 + (tprT - 1) * 0.25; }

    const k = 1 - Math.exp(-sec / 1.5);
    s.hr += (clamp(hrT, 20, 300) - s.hr) * k;
    s.tpr += (clamp(tprT, 0.3, 2.6) - s.tpr) * k;
    s.contract += (clamp(contractT, 0.2, 2.2) - s.contract) * k;
    if (s.stimPeriph > 0) s.hr = Math.max(0, s.hr - 260 * sec);   // the heart is held, and may stop

    // --- Breathing ---
    // After the vagi are cut the lung stretch afferents are gone with them, so the breaths become fewer and
    // deeper (Ghai, p. 347)
    const rrT = RR_REST * (0.34 + 1.4 * respDrive) * (s.vagiCut ? 0.62 : 1);
    const depthT = (0.34 + 1.4 * respDrive) * (s.vagiCut ? 1.55 : 1);
    s.rr += (clamp(rrT, 0, 70) - s.rr) * (1 - Math.exp(-sec / 1.2));
    s.depth += (clamp(depthT, 0.05, 2.6) - s.depth) * (1 - Math.exp(-sec / 1.2));

    // --- The cycles ---
    s.beat += (dt / 60000) * s.hr;
    s.breath += (dt / 60000) * s.rr;
    const bPhase = s.beat % 1;
    const rPhase = s.breath % 1;
    // Inspiration is the first 40% of the cycle; the record is drawn with expiration upward (Jain, p. 332)
    const inspiring = rPhase < 0.4 ? Math.sin(Math.PI * (rPhase / 0.4)) : 0;

    // Venous return: it rises as the chest expands in inspiration, and falls when the intrathoracic pressure is
    // raised. This is what puts the Traube–Hering waves on the record.
    // While the heart is held still the blood dams up in the veins; when it is let go that extra filling gives a
    // few large beats, which is the reactionary rise (Jain, p. 338)
    if (s.stimPeriph > 0) s.pooled = Math.min(0.4, s.pooled + 0.07 * sec);
    else s.pooled = Math.max(0, s.pooled - 0.055 * sec);
    const venous = s.volume * (1 + 0.14 * inspiring + (s.stimPeriph > 0 ? 0 : s.pooled)) * (s.thoracic > 0 ? 0.55 : 1);
    // A fast heart has little time to fill, so each beat throws out less: this is what keeps the output, and the
    // pressure, nearly steady when the rate alone changes, as after cutting the vagi (Jain, p. 338)
    const filling = clamp(1 - (s.hr - HR_REST) / 260, 0.45, 1.3);
    const sv = SV_REST * s.contract * filling * clamp(venous, 0.1, 1.4);
    const co = s.hr * sv;
    const mapT = co * s.tpr * K_MAP;
    s.map += (clamp(mapT, 0, 320) - s.map) * (1 - Math.exp(-sec / 0.6));

    // Blood volume creeps back as fluid shifts in from the tissues, unless the loss was too great
    const volT = s.irreversible ? 1 - s.lostFraction : 1 - s.lostFraction * 0.7;
    if (s.volume < volT) s.volume = Math.min(volT, s.volume + 0.0018 * sec);

    // --- What the writing point draws ---
    // Pulse pressure from the stroke volume; mercury's inertia damps it to 15–20 mmHg (Jain, p. 332)
    const pp = 42 * (sv / SV_REST) * (0.6 + 0.4 * s.tpr);
    const wave = Math.pow(Math.sin(Math.PI * clamp01(bPhase / 0.75)), 1.6) - 0.12 * Math.sin(2 * Math.PI * bPhase);
    s.bp = s.map + pp * 0.5 * wave;
    s.resp = s.depth * (rPhase < 0.4 ? -Math.sin(Math.PI * (rPhase / 0.4)) : Math.sin(Math.PI * ((rPhase - 0.4) / 0.6)));

    // The steady readings, smoothed over several breaths so the Traube-Hering swings do not count as a change
    const ka = 1 - Math.exp(-sec / 4);
    s.mapAvg += (s.map - s.mapAvg) * ka;
    s.hrAvg += (s.hr - s.hrAvg) * ka;
    s.rrAvg += (s.rr - s.rrAvg) * ka;
}

// --- Interventions ---

export type Group = 'carotid' | 'vagus' | 'drug' | 'other';
export interface Action {
    id: string;
    label: string;
    sub: string;
    group: Group;
    color: string;
    needsVagotomy?: boolean;
    toggle?: (s: Sim) => boolean;     // for the standing conditions: true while it is on
    watch?: number;                   // seconds to follow the response before writing the row down
    apply: (s: Sim) => void;
    seen: string;
    why: string;
    source: string;
}

const JAIN_P = (p: string) => `AK Jain, Essentials of MD/DNB Physiology Practical Examination, p. ${p}`;
const GHAI_P = (p: string) => `CL Ghai, A Textbook of Practical Physiology, 8th ed., p. ${p}`;

export const ACTIONS: Action[] = [
    {
        id: 'occlude-one', label: 'Occlude one carotid', sub: 'Clamp the right common carotid', group: 'carotid', color: '#fbbf24',
        toggle: s => s.occludeR && !s.occludeL,
        apply: s => { s.occludeR = !s.occludeR; s.occludeL = false; },
        seen: 'A slight rise in blood pressure and heart rate, with little change in breathing.',
        why: 'Less pressure reaches that carotid sinus, so its baroreceptors fire less and the medulla is released from some of its inhibition. The other sinus and the aortic receptors are still loaded, so they hold the rise down.',
        source: `${JAIN_P('335')}; ${GHAI_P('347')}`,
    },
    {
        id: 'occlude-both', label: 'Occlude both carotids', sub: 'Clamp both common carotids', group: 'carotid', color: '#f59e0b',
        toggle: s => s.occludeL && s.occludeR,
        apply: s => { const on = s.occludeL && s.occludeR; s.occludeL = !on; s.occludeR = !on; },
        seen: 'A clear rise in blood pressure and heart rate. Breathing is slightly depressed as the pressure climbs.',
        why: 'Both carotid sinuses are now unloaded, so almost all of their inhibitory discharge stops and the medullary cardiovascular neurons escape. Sympathetic outflow rises, constricting the vessels and driving the heart.',
        source: `${JAIN_P('335')}; ${GHAI_P('347')}`,
    },
    {
        id: 'distend', label: 'Distend the carotid sinus', sub: 'Stretch its wall from inside, 12 s', group: 'carotid', color: '#38bdf8',
        apply: s => { s.distend = 12; },
        seen: 'The heart slows and the blood pressure falls steeply; it recovers as soon as the stretch is let go.',
        why: 'Stretching the wall mimics a high pressure, so the baroreceptors fire hard. The reflex inhibits the vasomotor centre and excites the cardiac vagal centre: the opposite of occlusion.',
        source: JAIN_P('335'),
    },
    {
        id: 'vagotomy', label: 'Cut both vagi', sub: 'Bilateral vagotomy', group: 'vagus', color: '#a3e635',
        toggle: s => s.vagiCut, watch: 22,
        apply: s => { s.vagiCut = !s.vagiCut; if (!s.vagiCut) { s.stimPeriph = 0; s.stimCentral = 0; } },
        seen: 'The heart rate rises at once; the blood pressure hardly changes. Breathing becomes slower and deeper.',
        why: 'The resting vagal discharge that restrains the SA node is gone, so the rate climbs. Each beat fills less, so the output and the pressure stay much the same. The aortic baroreceptors and the lung stretch afferents are lost with the nerve, which is why later responses are bigger.',
        source: `${GHAI_P('347')}; ${JAIN_P('338')}`,
    },
    {
        id: 'stim-periph', label: 'Stimulate the peripheral end', sub: 'The cardiac end of the cut vagus, 8 s', group: 'vagus', color: '#4ade80', needsVagotomy: true,
        apply: s => { s.stimPeriph = 8; },
        seen: 'The heart slows or stops and the pressure falls, sometimes to nearly zero. When the stimulus stops, the pressure returns and may overshoot its old level.',
        why: 'These are the efferent fibres to the nodes and atria. The overshoot (the reactionary rise) comes from the blood that pooled during the arrest, which gives a large venous return and output, helped by the vasomotor centre roused by the low pressure.',
        source: JAIN_P('338'),
    },
    {
        id: 'stim-central', label: 'Stimulate the central end', sub: 'The brain end of the cut vagus, 8 s', group: 'vagus', color: '#22d3ee', needsVagotomy: true,
        apply: s => { s.stimCentral = 8; },
        seen: 'Breathing stops for as long as the stimulus lasts. The blood pressure changes little, usually rising slightly.',
        why: 'The afferents of the Hering–Breuer reflex run in the vagus, and firing them inhibits inspiration. The pressure response is inconstant because the nerve carries afferents from several reflexogenic areas at once.',
        source: `${GHAI_P('348')}; ${JAIN_P('338')}`,
    },
    {
        id: 'adrenaline', label: 'Adrenaline', sub: '1 in 10,000, intravenously', group: 'drug', color: '#f87171',
        apply: s => { s.adrenaline = 14; s.noradrenaline = 0; s.ach = 0; },
        seen: 'A brief small dip, then a marked rise in pressure with a faster heart. Breathing stops for a few seconds at the height of the rise.',
        why: 'Through β receptors it drives the heart and at first dilates some vessels, which gives the dip; the rise is from the larger cardiac output. The pause in breathing is adrenaline apnoea: the baroreceptor discharge set off by the high pressure also depresses the respiratory centre nearby.',
        source: `${JAIN_P('333')}; ${GHAI_P('348')}`,
    },
    {
        id: 'noradrenaline', label: 'Noradrenaline', sub: '1 in 10,000, intravenously', group: 'drug', color: '#fb7185',
        apply: s => { s.noradrenaline = 18; s.adrenaline = 0; s.ach = 0; },
        seen: 'No initial dip: the pressure rises higher and stays up longer than with adrenaline, and the heart slows a little.',
        why: 'It constricts nearly all the systemic arterioles through α₁ receptors. The slowing is the baroreceptor reflex answering the high pressure, and the mean pressure stays up in spite of it.',
        source: `${GHAI_P('348')}; ${JAIN_P('333')}`,
    },
    {
        id: 'ach', label: 'Acetylcholine', sub: '1 in 100,000, intravenously', group: 'drug', color: '#fbbf24',
        apply: s => { s.ach = 10; s.adrenaline = 0; s.noradrenaline = 0; },
        seen: 'A deep fall in pressure with marked slowing of the heart. After atropine the same dose does nothing.',
        why: 'It slows the heart and weakens its beat through muscarinic receptors, and dilates the vessels. Atropine occupies those receptors, so the response is abolished.',
        source: `${JAIN_P('334')}; ${GHAI_P('348')}`,
    },
    {
        id: 'atropine', label: 'Atropine', sub: '1 in 1,000, intravenously', group: 'drug', color: '#c084fc',
        toggle: s => s.atropine > 0,
        apply: s => { s.atropine = s.atropine > 0 ? 0 : 150; },
        seen: 'The heart rate rises and the pressure lifts a little. Acetylcholine and vagal stimulation now have no effect.',
        why: 'It blocks the muscarinic receptors, so the resting vagal tone no longer reaches the node. How much the rate rises therefore shows how much vagal tone the animal had.',
        source: `${JAIN_P('334')}; ${GHAI_P('347')}`,
    },
    {
        id: 'asphyxia', label: 'Asphyxia', sub: 'Close the airway', group: 'other', color: '#94a3b8',
        toggle: s => s.asphyxia, watch: 75,
        apply: s => { s.asphyxia = !s.asphyxia; },
        seen: 'Breathing becomes rapid and deep and the pressure and rate climb. After two or three minutes all of them fall again.',
        why: 'Hypoxia with hypercapnia: the high PCO₂ drives the vasomotor and respiratory centres, and the low PO₂ acts reflexly through the carotid and aortic bodies. Later, carbon dioxide itself depresses the centres and the heart, so the pressure falls.',
        source: `${JAIN_P('334')}; ${GHAI_P('348')}`,
    },
    {
        id: 'thoracic', label: 'Raise the intrathoracic pressure', sub: 'Hold it raised, 10 s', group: 'other', color: '#60a5fa',
        apply: s => { s.thoracic = 10; },
        seen: 'The blood pressure falls while it is held, and returns as soon as it is released.',
        why: 'A positive pressure in the chest opposes the filling of the great veins, so the venous return and the cardiac output fall. It is the mirror image of the inspiratory rise.',
        source: GHAI_P('348'),
    },
    {
        id: 'bleed-10', watch: 30, label: 'Blood loss 10%', sub: 'Mild haemorrhage', group: 'other', color: '#fca5a5',
        apply: s => { s.lostFraction = Math.min(1, s.lostFraction + 0.10); s.volume = Math.max(0.05, s.volume - 0.10); },
        seen: 'A slight fall in pressure, made up again within a minute or two. Breathing hardly changes.',
        why: 'A loss of this size is met by the baroreceptor reflex: the heart speeds up, the vessels constrict and fluid moves in from the tissues, so the pressure comes back without any transfusion.',
        source: JAIN_P('338'),
    },
    {
        id: 'bleed-25', watch: 30, label: 'Blood loss 25%', sub: 'Moderate haemorrhage', group: 'other', color: '#f87171',
        apply: s => { s.lostFraction = Math.min(1, s.lostFraction + 0.25); s.volume = Math.max(0.05, s.volume - 0.25); },
        seen: 'A clear fall in pressure with a fast heart and stimulated breathing. It recovers slowly, over many minutes.',
        why: 'The output falls with the venous return. The reflexes compensate as far as they can, and the poorly perfused carotid bodies drive the breathing. Given time, or a transfusion, the pressure returns: reversible shock.',
        source: `${JAIN_P('338')}; ${GHAI_P('348')}`,
    },
    {
        id: 'bleed-40', watch: 30, label: 'Blood loss 40%', sub: 'Severe haemorrhage', group: 'other', color: '#dc2626',
        apply: s => {
            s.lostFraction = Math.min(1, s.lostFraction + 0.40); s.volume = Math.max(0.05, s.volume - 0.40);
            if (s.lostFraction >= 0.4) s.irreversible = true;
        },
        seen: 'The pressure falls below 40 mmHg, slow waves appear on the record, and breathing is driven hard. Transfusion no longer brings it back.',
        why: 'Below about 60 mmHg the baroreceptors fall silent, so the vasomotor centre swings rhythmically and Mayer waves appear. Past this much loss, positive feedback takes over and the state is irreversible.',
        source: JAIN_P('340'),
    },
    {
        id: 'transfuse', watch: 30, label: 'Transfuse', sub: 'Replace the lost volume', group: 'other', color: '#4ade80',
        apply: s => { if (!s.irreversible) { s.lostFraction = 0; s.volume = 1; } },
        seen: 'In reversible shock the pressure and breathing come back to normal. After a loss of more than 40% nothing changes.',
        why: 'Whole blood restores the circulating volume and keeps it there. Saline alone would lift the pressure only briefly, having no cells or plasma proteins to hold it in the vessels.',
        source: JAIN_P('339'),
    },
];
export const GROUP_TITLE: Record<Group, string> = {
    carotid: 'Carotid sinus', vagus: 'Vagus nerve', drug: 'Drugs, intravenously', other: 'Other variables',
};
export const GROUP_ICON: Record<Group, React.ReactNode> = {
    carotid: <CircleDot className="w-4 h-4 text-amber-300" />,
    vagus: <Scissors className="w-4 h-4 text-lime-300" />,
    drug: <Syringe className="w-4 h-4 text-rose-300" />,
    other: <Wind className="w-4 h-4 text-sky-300" />,
};

// --- The record: blood pressure above, respiration below, on one sheet of paper ---

export interface Sample { x: number; bp: number; resp: number }
export interface Mark { x: number; text: string; color: string }

export const Chart = ({ data, marks, paperT, damped }: { data: Sample[]; marks: Mark[]; paperT: number; damped: boolean }) => {
    const CW = 920, CH = 430;
    const left = 52, right = 16, top = 64;
    const bpH = 190, gap = 26, respH = 86;
    const plotW = CW - left - right;
    const x0 = Math.max(0, paperT - WINDOW_MS);
    const xs = (x: number) => left + ((x - x0) / WINDOW_MS) * plotW;
    const bpY = (v: number) => top + bpH - (clamp(v, 0, 220) / 220) * bpH;
    const respY0 = top + bpH + gap + respH / 2;
    const respYs = (v: number) => respY0 - clamp(v, -2.6, 2.6) * (respH / 5.4);

    let lo = 0, hi = data.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (data[mid].x < x0) lo = mid + 1; else hi = mid; }
    const shown = data.slice(Math.max(0, lo - 1));
    const line = (sel: (s: Sample) => number, ys: (v: number) => number) =>
        shown.length > 1 ? `M ${shown.map(p => `${xs(p.x).toFixed(1)},${ys(sel(p)).toFixed(1)}`).join(' L ')}` : '';

    const seconds: number[] = [];
    for (let t = Math.ceil(x0 / 5000) * 5000; t <= Math.min(paperT, x0 + WINDOW_MS); t += 5000) seconds.push(t);
    const timeY = top + bpH + gap + respH + 30;
    const seen = marks.filter(mk => mk.x >= x0);

    return (
        <svg viewBox={`0 0 ${CW} ${CH}`} className="w-full h-full" preserveAspectRatio="xMidYMid meet">
            <rect x={0} y={0} width={CW} height={CH} fill="#020617" rx={8} />
            {[0, 40, 80, 120, 160, 200].map(v => (
                <g key={v}>
                    <line x1={left} y1={bpY(v)} x2={CW - right} y2={bpY(v)} stroke={v === 0 ? '#166534' : '#14532d'} />
                    <text x={left - 6} y={bpY(v) + 4} textAnchor="end" fill="#166534" fontSize={12} fontFamily="monospace">{v}</text>
                </g>
            ))}
            <text x={16} y={top + bpH / 2} fill="#166534" fontSize={11} fontFamily="monospace" textAnchor="middle"
                transform={`rotate(-90 16 ${top + bpH / 2})`}>mmHg</text>
            <path d={line(s => s.bp, bpY)} fill="none" stroke="#4ade80" strokeWidth={1.5} strokeLinejoin="round" />
            <text x={left + 6} y={top + 16} fill="#4ade80" fontSize={13} fontFamily="monospace" fontWeight="bold">
                BP {damped ? '(mercury manometer)' : '(electronic transducer)'}
            </text>

            <line x1={left} y1={respY0} x2={CW - right} y2={respY0} stroke="#14532d" />
            <path d={line(s => s.resp, respYs)} fill="none" stroke="#38bdf8" strokeWidth={1.5} strokeLinejoin="round" />
            <text x={left + 6} y={top + bpH + gap + 14} fill="#38bdf8" fontSize={13} fontFamily="monospace" fontWeight="bold">Respiration (expiration ↑)</text>

            {/* Time marker, as on the smoked paper: one mark every 5 s */}
            <line x1={left} y1={timeY} x2={xs(Math.min(paperT, x0 + WINDOW_MS))} y2={timeY} stroke="#4b5563" strokeWidth={1.5} />
            {seconds.map(t => (
                <g key={t}>
                    <line x1={xs(t)} y1={timeY - 7} x2={xs(t)} y2={timeY} stroke="#6b7280" strokeWidth={1.5} />
                    <text x={xs(t)} y={timeY + 16} textAnchor="middle" fill="#4b5563" fontSize={11} fontFamily="monospace">{Math.round(t / 1000)}s</text>
                </g>
            ))}
            <text x={CW - right} y={timeY + 16} textAnchor="end" fill="#4b5563" fontSize={11} fontFamily="monospace">time marker, 1 per 5 s</text>

            {seen.map((mk, i) => {
                const x = xs(mk.x);
                const textY = i % 2 === 0 ? 24 : 46;
                const anchor = x < 120 ? 'start' : x > CW - 140 ? 'end' : 'middle';
                return (
                    <g key={`${mk.x}-${i}`}>
                        <text x={x} y={textY} textAnchor={anchor} fill={mk.color} fontSize={14} fontFamily="monospace" fontWeight="bold">{mk.text}</text>
                        <line x1={x} y1={textY + 5} x2={x} y2={top + bpH + gap + respH} stroke={mk.color} strokeWidth={1.4} strokeDasharray="4 3" opacity={0.75} />
                    </g>
                );
            })}
        </svg>
    );
};

// --- Main component ---

export interface Values { map: number; hr: number; rr: number }
// A change counts when it is more than a twenty-fifth of the reading, and at least 3 units
export const arrow = (a: number, b: number) => {
    const d = Math.max(0.04 * a, 3);
    return b > a + d ? '↑' : b < a - d ? '↓' : '–';
};
