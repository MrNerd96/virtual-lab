import { GHAI, PAL, JAIN, RASHMI } from '../questions/books';

// The Instruments module: one entry per instrument. This file is text only (no 3D code), so the instruments
// menu stays light; the 3D viewer and the models load only when an instrument is opened.
// Facts from CL Ghai and GK Pal, written in our own words; page numbers are the printed pages of the user's copies.

export type InstrumentId = 'rbc-pipette' | 'wbc-pipette' | 'neubauer-chamber' | 'kymograph' | 'langendorff' | 'dales-apparatus' | 'bp-recording' | 'sahli' | 'esr-tubes';

export interface InstrumentPart {
    id: string;   // matches the part's mesh in the 3D model
    name: string;
    note: string;
}

export interface Instrument {
    id: InstrumentId;
    name: string;
    alsoCalled: string;
    summary: string;                            // one line under the name
    usedFor: string[];
    parts: InstrumentPart[];
    facts: string[];                            // how it works
    viva: { q: string; a: string }[];
    source: string;
    experiment?: { view: string; label: string }; // the practical it is used in, if the app has it
    compareWith?: InstrumentId;
}

export const INSTRUMENTS: Instrument[] = [
    {
        id: 'rbc-pipette',
        name: 'RBC Pipette',
        alsoCalled: 'Red cell diluting pipette · slow-speed pipette',
        summary: 'Dilutes blood 1 in 200 for the red cell count.',
        usedFor: [
            'Diluting blood for the total RBC count, usually 1 in 200 with Hayem\'s fluid.',
            'Also for platelet and sperm counts, and for WBC counts when they are very high, as in some leukaemias.',
        ],
        parts: [
            { id: 'tip', name: 'Conical tip', note: 'Finely ground tip that is dipped into the blood drop and then into the diluting fluid.' },
            { id: 'stem', name: 'Stem', note: 'Long stem with a narrow capillary bore. From the tip to mark 1 it holds 1 part. Its bore is finer than the WBC pipette\'s.' },
            { id: 'marks', name: 'Graduations 0.5 and 1', note: 'The stem is divided into 10 equal parts, numbered only at 0.5 (middle) and 1 (where the stem meets the bulb). A white strip behind them makes them easy to read.' },
            { id: 'bulb', name: 'Bulb', note: 'Holds 100 parts, from mark 1 to mark 101. The blood is diluted only in the bulb.' },
            { id: 'bead', name: 'Red bead', note: 'Rolls freely to mix blood with the fluid, identifies the pipette at a glance, and shows it is dry when it rolls freely.' },
            { id: 'top-mark', name: 'Mark 101', note: 'Etched just above the bulb. The diluting fluid is drawn up to this mark.' },
            { id: 'tube', name: 'Rubber tube', note: 'Soft tube, 25–30 cm long, for gentle suction while you hold the pipette level and watch the column.' },
            { id: 'mouthpiece', name: 'Mouthpiece', note: 'Red on the RBC pipette.' },
        ],
        facts: [
            'The marks are relative volumes (parts), not cubic millimetres.',
            'Blood to 0.5 and fluid to 101: 0.5 part of blood in the 100 parts of the bulb gives 1 in 200 (dilution factor 200).',
            'Blood to 1 and fluid to 101 gives 1 in 100.',
            'The fluid left in the stem never mixes with the blood, so the first two drops are discarded before charging the chamber.',
            'It dilutes ten times more than the WBC pipette, yet its bulb is not ten times bigger, because its bore is much finer.',
        ],
        viva: [
            { q: 'How do you tell the RBC pipette from the WBC pipette?', a: 'Red bead and red mouthpiece, a larger bulb, mark 101 above the bulb and a narrower bore. The WBC pipette has a white bead and mark 11.' },
            { q: 'What does the bead do?', a: 'It mixes the blood with the diluting fluid, shows whether the pipette is dry (it rolls freely), and identifies the pipette at a glance.' },
            { q: 'Why is it called a slow-speed pipette?', a: 'Its narrow bore lets a drop form only slowly at the tip, so it is held at a steeper angle (about 60–70°) while charging the chamber.' },
            { q: 'Why is the pipette rolled to mix, and never shaken end to end?', a: 'End-to-end shaking forces cells out of the bulb into the stem, which spoils the dilution.' },
            { q: 'How is a pipette with blood clotted in the stem cleaned?', a: 'It is soaked in strong nitric acid for 24 hours, washed, and the bore is cleared with a fine wire.' },
        ],
        source: `${GHAI}, pp. 24–27, 30; ${PAL}, pp. 39–41`,
        experiment: { view: 'rbc-count', label: 'RBC Count' },
        compareWith: 'wbc-pipette',
    },
    {
        id: 'wbc-pipette',
        name: 'WBC Pipette',
        alsoCalled: 'White cell diluting pipette · fast-speed pipette',
        summary: 'Dilutes blood 1 in 20 for the total leucocyte count.',
        usedFor: [
            'Diluting blood for the total leucocyte count (TLC), usually 1 in 20 with Türk\'s fluid.',
        ],
        parts: [
            { id: 'tip', name: 'Conical tip', note: 'Finely ground tip that is dipped into the blood drop and then into the diluting fluid.' },
            { id: 'stem', name: 'Stem', note: 'From the tip to mark 1 it holds 1 part. Its bore is wider than the RBC pipette\'s, so it holds more blood.' },
            { id: 'marks', name: 'Graduations 0.5 and 1', note: 'The stem is divided into 10 equal parts, numbered only at 0.5 (middle) and 1 (where the stem meets the bulb). A white strip behind them makes them easy to read.' },
            { id: 'bulb', name: 'Bulb', note: 'Holds 10 parts, from mark 1 to mark 11. The blood is diluted only in the bulb.' },
            { id: 'bead', name: 'White bead', note: 'Rolls freely to mix blood with the fluid, identifies the pipette at a glance, and shows it is dry when it rolls freely.' },
            { id: 'top-mark', name: 'Mark 11', note: 'Etched just above the bulb. The diluting fluid is drawn up to this mark.' },
            { id: 'tube', name: 'Rubber tube', note: 'Soft tube, 25–30 cm long, for gentle suction while you hold the pipette level and watch the column.' },
            { id: 'mouthpiece', name: 'Mouthpiece', note: 'White on the WBC pipette.' },
        ],
        facts: [
            'The marks are relative volumes (parts), not cubic millimetres.',
            'Blood to 0.5 and fluid to 11: 0.5 part of blood in the 10 parts of the bulb gives 1 in 20 (dilution factor 20).',
            'Blood to 1 and fluid to 11 gives 1 in 10.',
            'The fluid left in the stem never mixes with the blood, so the first two drops are discarded before charging the chamber.',
            'The bulb holds 10 times the volume of the stem (100 times in the RBC pipette).',
        ],
        viva: [
            { q: 'How do you tell the WBC pipette from the RBC pipette?', a: 'White bead and white mouthpiece, a smaller bulb, mark 11 above the bulb and a wider bore. The RBC pipette has a red bead and mark 101.' },
            { q: 'Why is it called a fast-speed pipette?', a: 'Its wider bore makes a drop form quickly, and a larger one, so it is held flatter (about 10–20°) and for a shorter time while charging.' },
            { q: 'What units are the marks on the pipette in?', a: 'None. They show only relative volumes (parts) compared with one another.' },
            { q: 'Why should the diluting fluid be drawn up without delay, but slowly?', a: 'Any delay lets the blood clot in the stem; drawing too fast leaves a film of viscous blood stuck to the bore.' },
            { q: 'What is the function of the bulb?', a: 'The blood is diluted only in the bulb, and since its volume is known, the dilution is in exactly known proportions.' },
        ],
        source: `${GHAI}, pp. 24–27, 30; ${PAL}, pp. 39–41`,
        experiment: { view: 'wbc-count', label: 'WBC Count (TLC)' },
        compareWith: 'rbc-pipette',
    },
    {
        id: 'neubauer-chamber',
        name: 'Neubauer Chamber',
        alsoCalled: 'Improved Neubauer counting chamber · haemocytometer',
        summary: 'Holds a film of diluted blood exactly 0.1 mm deep over a ruled grid, for counting cells.',
        usedFor: [
            'Counting red cells, white cells and platelets in diluted blood: a known volume is spread under the coverslip and the cells over the grid are counted.',
        ],
        parts: [
            { id: 'slide', name: 'Thick glass slide', note: 'A single solid, heavy glass slide. Its middle third carries the platforms and trenches.' },
            { id: 'platforms', name: 'Lateral platforms', note: 'The raised platforms on either side. The coverslip rests on them and bridges the moats.' },
            { id: 'central', name: 'Central platform', note: 'Exactly 0.1 mm lower than the lateral platforms, and split in two by a short transverse trench. Each half (floor piece) carries a counting grid; the silvered floor of a Bright-Line chamber shows the grid clearly.' },
            { id: 'moats', name: 'Moats (H-shaped trench)', note: 'Trenches on both sides of the central platform which, with the transverse trench, form an H. Fluid running into them means the chamber is overcharged.' },
            { id: 'grid', name: 'Counting grid', note: '3 mm × 3 mm, in nine 1 mm squares. The 4 corner squares (16 squares each) are for WBCs; the central square (25 medium squares in triple lines, each of 16 smallest squares) is for RBCs. Choosing it zooms in on the rulings.' },
            { id: 'coverslip', name: 'Coverslip', note: 'An optically plane coverslip laid on the lateral platforms. It leaves a capillary space exactly 0.1 mm deep over the floor pieces.' },
            { id: 'print', name: 'Etched specifications', note: 'The depth (0.100 mm) and the area of the smallest square (0.0025 mm², i.e. 1/400 mm²) are etched on the chamber.' },
        ],
        facts: [
            'Depth between the floor piece and the coverslip: 0.1 mm.',
            'Each large square is 1 mm², so it holds 0.1 mm³ of diluted blood.',
            'RBCs are counted in 80 smallest squares (5 groups of 16), each 1/4000 mm³, in all 1/50 mm³.',
            'Fluid in the moats is overcharging; a bare patch or air bubbles is undercharging. Either way, wash and recharge.',
        ],
        viva: [
            { q: 'What is the depth of the counting chamber?', a: '0.1 mm, between the floor piece and the underside of the coverslip.' },
            { q: 'Which squares are used for the RBC count?', a: 'The four corner medium squares and the central one of the central large square: 80 smallest squares in all.' },
            { q: 'What is overcharging?', a: 'Diluted blood running into the moats. The chamber is washed, dried and charged again.' },
            { q: 'Why wait 2–3 minutes after charging before counting?', a: 'So the cells settle on the grid and stop moving with the currents in the fluid.' },
        ],
        source: `${GHAI}, pp. 24, 28–30; ${PAL}, pp. 42–43; ${JAIN}, p. 10`,
        experiment: { view: 'rbc-count', label: 'RBC Count' },
    },
    {
        id: 'kymograph',
        name: 'Kymograph',
        alsoCalled: 'E-8 recording drum · Sherrington–Starling type · student kymograph',
        summary: 'A drum turning at a known, steady speed under a writing lever, so a movement is written out against time.',
        usedFor: [
            'Recording the movements of a muscle or the heart (amphibian practicals): simple muscle twitch, effect of load, temperature and successive stimuli, tetanus, fatigue, and the frog\'s heart beat.',
        ],
        parts: [
            { id: 'base', name: 'Cabinet (motor & gear box)', note: 'A white steel cabinet on rubber feet, holding a constant-speed electric motor and the gear box that turns the spindle. Louvres on the side let the motor cool.' },
            { id: 'speed', name: 'Speed lever', note: 'Slides in a gated slot to one of eight gear steps, marked in millimetres of paper passing the writing point each second with the 6 inch drum: .12, .25, 1.25, 2.5, 12.5, 25, 320 and 640 mm/s. At N (neutral) the motor runs but the drum is not driven.' },
            { id: 'switch', name: 'Mains switch', note: 'Red rocker switch that glows while the motor is on, beside the mains socket (220 V AC).' },
            { id: 'clutch', name: 'Neutralising clutch', note: 'Lever on the side: ENG(aged) couples the drum to the gear box; DIS ENG(aged) frees it, so it stops at once and can be turned by hand to bring the paper to the writing point.' },
            { id: 'spindle', name: 'Spindle', note: 'Vertical chrome-plated steel shaft, turned by the gear box. The drum is clamped on it and turns with it.' },
            { id: 'lift', name: 'Screw lift', note: 'The stepped, knurled head on top of the spindle raises or lowers the drum on it, so several tracings can be written one above the other on the same paper.' },
            { id: 'drum', name: 'Recording drum', note: 'A 6 inch (15 cm) cylinder with cross-spoked ends, so its surface is 47 cm round. A knurled screw in the sleeve on its top hub locks it on the spindle.' },
            { id: 'paper', name: 'Smoked paper', note: 'Glazed paper wrapped round the drum, its ends glued, then blackened with soot from a smoky flame. The writing point scratches the soot away, leaving a white line. Afterwards the tracing is fixed by dipping it in varnish (shellac or resin in spirit).' },
            { id: 'contact', name: 'Contact arm & terminals', note: 'A black arm clamped on the spindle meets a spring contact in a clear acrylic block once every turn, closing a circuit through the red and black terminals. Wired to the stimulator, it gives a stimulus at the same point on the paper each turn, so successive curves fall one on top of another. The arm is set round so they fall clear of the paper\'s glued seam.' },
            { id: 'lever', name: 'Writing lever', note: 'An accessory on its own stand. A light lever pivoted near one end: the muscle pulls the short arm, and the long arm magnifies the movement about ten times at the writing point.' },
            { id: 'stylus', name: 'Writing point', note: 'A thin, flexible strip at the tip of the lever. It must lie parallel to the drum and touch it only lightly, or friction will spoil the curve.' },
            { id: 'stand', name: 'Stand & clamps', note: 'Heavy stand on a triangular cast foot. Two boss heads hold rods: the upper one carries the fork in which the lever\'s axle turns, the lower one ends in the clamp that grips the femur.' },
            { id: 'muscle', name: 'Muscle & thread', note: 'Frog gastrocnemius, its femur clamped and its tendon tied by a thread to the hook on the lever\'s short arm. On stimulating it twitches: latent period about 10 ms, contraction 40 ms, relaxation 50 ms.' },
        ],
        facts: [
            'Kymograph means wave writer (Greek kyma, wave; graphein, to write). Carl Ludwig introduced it in 1847.',
            'The drum turns so the paper under the writing point moves to the left: the tracing reads from left to right in time.',
            'Paper speed is distance per second, so time on a tracing = length ÷ speed. At 640 mm/s a twitch of 0.1 s is 64 mm long; at 2.5 mm/s it is a line only 0.25 mm wide.',
            'With the drum still, a still lever makes a point and a twitch makes a vertical line; with the drum turning, a still lever writes a level base line.',
        ],
        viva: [
            { q: 'What is a kymograph?', a: 'A recording drum turning at a known, steady speed, on which a writing lever records a movement against time.' },
            { q: 'Why is the paper smoked?', a: 'A writing point scratching soot needs very little force, so the friction hardly alters the movement being recorded.' },
            { q: 'Which drum speed is used to record a simple muscle twitch?', a: 'The fastest speed, so the 0.1 s twitch is spread out enough to measure its latent, contraction and relaxation periods.' },
            { q: 'Which speed is used for fatigue or the heart beat?', a: 'A slow speed, so many contractions over minutes fit on one turn of the drum.' },
            { q: 'How are successive curves superimposed?', a: 'By stimulating from the contact on the spindle, which closes at the same point of every turn.' },
            { q: 'How is a tracing preserved?', a: 'It is cut off the drum, labelled, and dipped in varnish (shellac or resin dissolved in spirit) and dried, which fixes the soot.' },
        ],
        source: 'Makers\' photographs and specifications of the E-8 electrically driven recording drum (6 inch drum, eight speeds 0.12–640 mm/s and neutral, neutralising clutch); Science Museum Group and Physiological Society descriptions of the smoked drum',
        experiment: { view: 'twitch', label: 'Simple Muscle Twitch' },
    },
    {
        id: 'langendorff',
        name: 'Langendorff Apparatus',
        alsoCalled: 'Isolated mammalian heart perfusion apparatus',
        summary: 'Keeps an isolated mammalian heart beating by perfusing its coronary vessels through the aorta with warm, oxygenated Ringer-Locke.',
        usedFor: [
            'Recording the beat of the isolated rabbit heart and the effects of drugs, ions, perfusion pressure and lack of oxygen on it.',
            'Measuring the coronary flow, by collecting the fluid that drips from the heart.',
        ],
        // The model follows photographs of the department's own apparatus; how the parts are used follows AK Jain Ch 68
        parts: [
            { id: 'reservoirs', name: 'Reservoir bottles', note: 'Mariotte bottles of Ringer-Locke\'s solution, held high on the stand, about a metre above the heart, each with an outlet at its foot. With two, the heart can be changed from one fluid to another.' },
            { id: 'head-tubes', name: 'Pressure-head tubes', note: 'Tall glass tubes, one fed by each bottle. A fine glass tube from the oxygen cylinder runs down each one, so that a steady stream of oxygen bubbles through the fluid all through the experiment.' },
            { id: 'y-piece', name: 'Y-piece', note: 'Joins the two columns into the single rubber tube that runs down to the bath. Closing one limb with a clip chooses which fluid reaches the heart.' },
            { id: 'bath', name: 'Thermostatic bath', note: 'A clear perspex tank of water with a heating element, a thermostat and a stirrer, set so that the fluid leaving the cannula is at 37 °C.' },
            { id: 'inner-tubes', name: 'Inner glass tubes', note: 'Two glass tubes standing in the bath on rubber stoppers (this is a two-unit bath), each with a bent glass tube clamped over it. Their drain tubes run under the bath and hang down at the back, closed by wire clips.' },
            { id: 'coil', name: 'Warming coil', note: 'A coiled glass tube lying in the bath. The Ringer-Locke runs through it and takes up the heat of the water before it reaches the heart.' },
            { id: 'heater', name: 'Immersion heater', note: 'A U-shaped heating element in the water. The controller switches it on and off to hold the set temperature.' },
            { id: 'stirrer', name: 'Stirrer pump', note: 'A small pump that keeps the water moving, so the whole bath is at one temperature.' },
            { id: 'probe', name: 'Temperature probe', note: 'Dips into the water and tells the controller its temperature.' },
            { id: 'control', name: 'Control panel', note: 'Mains switch, the switch for the heater and stirrer, and a digital controller showing the measured temperature (PV) above the set temperature (SV).' },
            { id: 'cannula', name: 'Heart cannula', note: 'A glass cannula with a central bulb, two side arms and a nozzle pointing down. The aorta is tied on the nozzle, which must stay above the aortic valve and the coronary arteries, so the fluid runs back down the aorta into the coronaries. One side arm leads to the manometer and the thermometer fits into the other. Drugs are injected with a syringe into the rubber tube just above it, at the screw clip.' },
            { id: 'thermometer', name: 'Thermometer', note: 'Fits into a side arm of the cannula and shows the temperature of the fluid just before it reaches the heart: 37 °C.' },
            { id: 'manometer', name: 'Mercury manometer', note: 'A U-tube of mercury joined to a side arm of the cannula. It shows the perfusion pressure, which is held at 60–80 mmHg. The scale beside the open limb reads mmHg: as that limb rises the other falls as much, so each centimetre of rise is 20 mmHg.' },
            { id: 'clip', name: 'Heart clip', note: 'A small spring clip, like a safety pin, that grips the apex of the heart; the thread is tied to it. (Jain passes a pin with a thread through the apex instead.) Without a heart it hangs on an S-hook under the tip of the cannula.' },
            { id: 'pulleys', name: 'Pulleys and thread', note: 'Two pulleys, each a brass clamp on a lower cross bar with a clear wheel at the bottom. The thread from the apex runs down under the right pulley and up to the lever, so each beat pulls the lever down.' },
            { id: 'lever', name: 'Heart lever', note: 'A light brass lever with a notched arm, a return spring and a writing point. It magnifies the movement of the apex and writes it on a slow-moving drum (2.5 mm/s).' },
            { id: 'holders', name: 'Brass holders', note: 'Brass clamps on the rim of the bath that carry spring wires for holding a preparation over the bath.' },
            { id: 'stand', name: 'Stand', note: 'A heavy base plate with two tall uprights for the reservoirs, the frame that carries the bath, and cross bars for the cannula, pulleys and lever.' },
        ],
        facts: [
            'The heart is perfused backwards through the aorta: the fluid closes the aortic valve and runs down the coronary arteries into the heart muscle.',
            'Most of the fluid returns through the coronary veins to the right atrium and drips out through the venae cavae; the little that reaches the left ventricle through the Thebesian veins is pumped back into the aorta.',
            'Ringer-Locke\'s solution: NaCl 0.9, KCl 0.042, CaCl₂ 0.024, NaHCO₃ 0.015 and glucose 0.1 g/dL. The salts keep it isotonic, calcium keeps the heart contracting, bicarbonate holds the pH at 7.1–7.6 and glucose feeds the heart. Glucose is added on the day of use.',
            'The fluid must be oxygenated, at 37 °C and at a perfusion pressure of 60–80 mmHg.',
        ],
        viva: [
            { q: 'Why must the nozzle of the cannula not pass the aortic valve?', a: 'The fluid would pour into the left ventricle instead of the coronary arteries. The ventricle is overstretched and enlarges, and the preparation stops working. The same happens if the coronaries are tied in with the aorta, or if the aortic valve is incompetent.' },
            { q: 'What happens if the perfusion pressure is raised above 80 mmHg or lowered below 60 mmHg?', a: 'Above 80 mmHg fluid enters the left ventricle and the heart enlarges. Below 60 mmHg the muscle is not perfused enough and the preparation fails after a time.' },
            { q: 'Why does the isolated heart become oedematous after some time?', a: 'Ringer-Locke contains no colloid to oppose the oncotic pressure of the tissue fluid, so fluid passes out into the tissues.' },
            { q: 'Why is Ringer-Locke made fresh?', a: 'Glucose added in advance ferments and alters the pH of the solution, so it is added on the same day.' },
            { q: 'Why is a short cut made in the pulmonary artery?', a: 'To let the fluid that has passed through the heart flow out freely.' },
            { q: 'Can Starling\'s law of the heart be shown with this preparation?', a: 'Yes, by changing it into the Starling heart-lung preparation.' },
        ],
        source: `Modelled on photographs of the department's apparatus; use of the parts from ${JAIN}, Ch 68, pp. 324–326`,
        experiment: { view: 'langendorff', label: 'Langendorff Perfused Heart' },
    },
    {
        id: 'dales-apparatus',
        name: 'Dale\'s Apparatus',
        alsoCalled: 'Dale\'s organ bath',
        summary: 'Keeps an isolated piece of smooth muscle, such as a segment of intestine, alive and moving in warm, aerated Tyrode\'s solution while its movements are recorded.',
        usedFor: [
            'Recording the movements of an isolated segment of rabbit intestine, and the effect of drugs and ions on them.',
        ],
        // Drawn from AK Jain Fig. 67.1 and GK Pal Fig. 73.1; the exact sizes are our own
        parts: [
            { id: 'bath', name: 'Perspex bath', note: 'A large rectangular perspex bath of water, kept at body temperature (37 °C). The organ bath stands in it.' },
            { id: 'heater', name: 'Heating element with thermostat', note: 'Heats the water and holds it at 37 °C.' },
            { id: 'stirrer', name: 'Stirrer', note: 'Keeps the water moving, so the whole bath is at one temperature.' },
            { id: 'thermometer', name: 'Thermometer', note: 'Shows the temperature of the water, which is checked often during the experiment.' },
            { id: 'organ', name: 'Central glass organ bath', note: 'A glass bath of about 20 mL standing in the warm water. It holds the Tyrode\'s solution and the tissue.' },
            { id: 'outlet', name: 'Outlet with clip', note: 'At the bottom of the organ bath. After each drug the solution is drained through it and the bath refilled with fresh Tyrode\'s solution.' },
            { id: 'airtube', name: 'Hollow bent glass tube', note: 'Curved at its lower end, where the lower end of the tissue is tied. Air or oxygen passes down it into the organ bath, slowly, 2–3 bubbles a second.' },
            { id: 'lever', name: 'Frontal writing lever', note: 'The upper end of the tissue is tied to it by a thread. It magnifies the movements and writes them on a slow kymograph drum.' },
            { id: 'rods', name: 'Rods and clamps', note: 'Hold the air tube and the frontal lever over the organ bath.' },
            { id: 'stand', name: 'Stand', note: 'Carries the bath at a convenient height.' },
        ],
        facts: [
            'Tyrode\'s solution (per 100 mL): glucose 0.1 g, NaCl 0.8 g, KCl 0.02 g, CaCl₂ 0.02 g, MgCl₂ 0.01 g, NaHCO₃ 0.01 g and NaH₂PO₄ 0.005 g. Glucose feeds the tissue, the salts keep it isotonic, and the bicarbonate and phosphate hold the pH at 7.4–7.6.',
            'The tissue is kept at 37 °C and aerated all the time; the solution is used freshly prepared.',
            'Between drugs the organ bath is drained and refilled with fresh Tyrode\'s solution, and the next drug is given only when the movements are normal again.',
        ],
        viva: [
            { q: 'What is the capacity of the central organ bath?', a: 'About 20 mL.' },
            { q: 'What happens if the lumen of the segment is obstructed?', a: 'The peristaltic contractions disappear, and only the rhythmic segmental contractions are recorded.' },
            { q: 'How does stretching the segment affect its movements?', a: 'Stretching raises the tone and the amplitude of contraction up to an optimal length; stretching it further has the opposite effect.' },
            { q: 'What is the clinical relevance of this experiment?', a: 'It helps explain atonic constipation and the colicky pain of intestinal spasm, and how to preserve intestinal movement during surgical handling.' },
        ],
        source: `${JAIN}, Ch 67, pp. 319–321; ${PAL}, Ch 73, pp. 489–490; ${RASHMI}, Ch 64, p. 275`,
        experiment: { view: 'intestine', label: 'Isolated Rabbit Intestine' },
    },
    {
        id: 'bp-recording',
        name: 'BP & Respiration Recording Set-up',
        alsoCalled: 'Long-paper (fluid drive) kymograph unit · mercury manometer · respirator',
        summary: 'The apparatus for recording the systemic arterial blood pressure by the direct method, and respiration, in the anaesthetised dog or rabbit.',
        usedFor: [
            'Recording the arterial blood pressure through a mercury manometer joined to a cannula in an artery, and the respiration through a tambour, on a long loop of smoked paper.',
            'Studying how the blood pressure and respiration respond to drugs, nerve stimulation and reflexes.',
        ],
        // Drawn from AK Jain Fig. 69.1; the parts as Jain Ch 69 and CL Ghai Expt 4-18 describe them. The exact sizes and
        // the layout of the room are our own.
        parts: [
            { id: 'large-cylinder', name: 'Large cylinder', note: 'The driving cylinder, on a power-driven axle over the gear box. It is the same kind of recording drum as in the nerve-muscle experiments, and it pulls the paper round.' },
            { id: 'small-cylinder', name: 'Small cylinder', note: 'Mounted on its own axle, which rolls passively as the paper moves. It stands on the sliding bed.' },
            { id: 'paper', name: 'Smoked paper', note: 'A long loop of paper blackened with soot, mounted round the two cylinders so that it rolls smoothly as the large cylinder turns. The writing points scratch away the soot and leave white lines. Here it carries a pressure record, with small cardiac waves on slower waves that follow the strokes of the respirator, above the zero line.' },
            { id: 'sliding-bed', name: 'Sliding bed', note: 'Carries the small cylinder and slides along a slot in the beam. Moving it away from the large cylinder takes up the slack and keeps the paper taut.' },
            { id: 'clamp', name: 'Clamp', note: 'A T-handled screw on the front of the sliding bed. Tightened, it locks the bed, and with it the small cylinder, at any position along the beam.' },
            { id: 'gearbox', name: 'Gears', note: 'The driving mechanism of the large cylinder: a motor under the beam turns a stepped (cone) pulley by a belt, and a pinion on the same axle turns the gear wheel of the cylinder. Moving the belt from step to step, and the speed control on the switch box, give the different speeds of the paper.' },
            { id: 'stand', name: 'Kymograph table', note: 'A heavy wooden bench on castors. A steel pillar with a screw jack and handwheel carries the cast-iron beam on which both cylinders stand; the jack raises or lowers the whole recording surface.' },
            { id: 'manometer', name: 'Mercury manometer with scale', note: 'A U-shaped glass tube of mercury on an adjustable stand. The outer limb is joined at its side to the pressure bottle and at its top to the arterial cannula. The movable scale between the limbs reads 0 to 24 (or 30); each mark is 10 mmHg of pressure in the system. Zero is set where the mercury stands level in both limbs.' },
            { id: 'float', name: 'Float and writing point', note: 'The float rides on the mercury of the inner limb. Its base is of a material mercury does not wet (Ghai: with a curved underside), and it carries a light, thin metal wire with the writing point at its end. A rise of 10 mmHg lifts it only 5 mm, because the mercury falls as much in the other limb.' },
            { id: 'plumb', name: 'Plumb', note: 'A small weight hanging from a thread on the wire. It keeps the writing point in contact with the smoked paper: it acts like a pendulum weight, a simple stabiliser worked by gravity.' },
            { id: 'pressure-bottle', name: 'Pressure bottle', note: 'A tightly corked bottle of 3.8% sodium citrate (isotonic, and an anticoagulant), joined by rubber tubing with a clamp to the side of the outer limb. The tubing from the manometer to the cannula is filled with it, so the blood that meets it in the cannula does not clot. A pressure as high as 240–300 mmHg can be raised in the system with the pump. Ghai raises the bottle instead to make the pressure.' },
            { id: 'pump-bulb', name: 'Pressure pump (rubber bulb)', note: 'A sphygmomanometer bulb with its valve, on the tube from the top of the bottle. Squeezing it pumps air into the bottle and raises the pressure in the system, as the bulb does in a BP apparatus.' },
            { id: 'pressure-tube', name: 'Pressure rubber tube', note: 'Thick-walled rubber tubing from the top of the outer limb to the arterial cannula, filled with the citrate solution.' },
            { id: 'tambour', name: 'Marey\'s tambour', note: 'A shallow capsule of polished metal, about 28 mm across, on the end of a straight metal tube that is also its air inlet and ends in a nozzle for the rubber tubing from the tracheal cannula. A sheet of thin rubber is tied over its face, the loose edges hanging round the rim. A steel cross-block on the stand holds the tube in its lower hole and a flat lever bar in its upper hole; set up, the bar and the lever lie in one straight line, the lever a flat strip standing on edge, its end pinned between the cheeks of a small hinge block at the bar\'s end, which carries a screw and nut. A flanged spool stands under the strip, a fork on its top pinned through one of the strip\'s row of holes, its broad flange stuck on the middle of the rubber (our reading of the maker\'s photograph of the loose parts). The air pushed in during expiration lifts the rubber, the spool and the lever; the hole the spool is pinned to sets the magnification. The lever writes the rate and depth of respiration, expiration upward.' },
            { id: 'markers', name: 'Time and signal markers', note: 'Two small electromagnetic markers with writing levers. The time recorder marks the paper at fixed intervals (1 per 5 s in Jain\'s records); the signal marker, worked by a key (Jain: an induction coil), marks the beginning and end of each procedure.' },
            { id: 'abscissograph', name: 'Abscissograph', note: 'A stem carrying a calibrated scale with adjustable writing points. The points set against the paper rule straight lines on it as it moves, such as the zero line and lines at known pressures to read the record against. (This use is our reading of the figure; the books only name it.)' },
            { id: 'respirator', name: 'Respiratory pump (respirator)', note: 'Gives artificial respiration in an emergency. On a steel frame with castors, an electric motor drives a worm reduction gearbox, whose pulley turns the large flywheel at the top of the pump column by a long belt. A crank on the flywheel works a connecting rod that rocks a graduated lever, and the lever drives the piston of the pump in the column. The rate is set at 12–14 a minute.' },
            { id: 'tidal', name: 'Handle to adjust tidal volume', note: 'The handwheel at the end of the graduated lever. Turning it moves the point where the connecting rod grips the lever along the scale, and so sets the stroke of the pump beforehand: 200 mL for a dog, 100 mL for a cat and 50 mL for a rabbit.' },
            { id: 'operating-table', name: 'Brodie operating table', note: 'The animal lies on it, held in position. Built to the standard Brodie design, as sold by Indian laboratory suppliers: a top 51 x 18 inches (130 x 46 cm), 40 inches (102 cm) high, fitted all round with cleats for tying the animal; a metal hot plate 24 x 12 inches in the top, warmed by two electric bulbs in a chamber beneath it and worked by switches at the end, to keep the animal warm; a removable head piece 11 x 9 inches; shelves below, wheels at one end and a handle at the other. (Ghai describes a table with a top in two halves and a drain pipe between them.)' },
            { id: 'uprights', name: 'Upright rods', note: 'Two stainless steel rods standing on blocks that slide in a slot along the edge of the table, to carry clamps for tubing and other fittings where they are needed.' },
            { id: 'holder', name: 'Ring of animal holder', note: 'The metal holder at the head end of the table that holds the head in position, as in the makers’ photographs: an upright rod at the corner of the table, a clamp on it with a knob screw holding a horizontal rod that runs in over the head, and at its end a stem down to the ring. The muzzle goes through the ring and the screw on the ring is turned down on the jaw; the jaws are tied with string. When the head is fixed in the holder the tongue is pulled out of the mouth; otherwise it slips back and blocks the larynx, and the animal may be unable to breathe (Jain).' },
            { id: 'tray', name: 'Instrument tray', note: 'Carried on a steel upright at the table. It holds the instruments, cannulas, swabs and drugs.' },
            { id: 'animal', name: 'The dog', note: 'Weighed, fully anaesthetised and placed supine on the operating table, the head fastened in the holder and the legs tied to the table with string (Jain): the forelimbs drawn back along the sides of the chest and the hind limbs stretched out behind, so that the neck, stretched out, is clear for the dissection. A thermometer in the rectum records its temperature (Jain). The neck and groin wounds are covered with cotton gauze soaked in Ringer solution. The chest rises and falls with each breath.' },
            { id: 'tracheal-cannula', name: 'Tracheal cannula and Y-piece', note: 'Put into the trachea through a transverse cut in its second or third ring, through a midline incision in the neck, and tied in. Its open end is joined to a Y-shaped glass cannula: one limb goes to Marey\'s tambour to record respiration, the other by rubber tubing to the respiratory pump, which is kept clamped until it is needed. On either side of the trachea both carotid arteries and vagus nerves are exposed and looped with separate ligatures, for the reflex experiments (Jain).' },
            { id: 'arterial-cannula', name: 'Arterial cannula', note: 'A three-way glass cannula with a central bulb, tied into the femoral artery in the groin, its nozzle towards the heart: the femoral artery is used to record the systemic arterial BP (Jain), which leaves both carotids free for the reflex experiments. One limb leads to the manometer, and the side arm, closed by a short rubber tube and clip, is for removing air bubbles or a clot (Ghai calls it the Francis-Francois cannula). Blood and citrate meet in the bulb.' },
            { id: 'venous-cannula', name: 'Venous cannula', note: 'A simple glass tube with a nozzle, tied into the femoral vein (which lies medial to the artery), its tip directed towards the heart. Drugs and saline are injected through the short rubber tube on it, which is closed with a clip.' },
        ],
        facts: [
            'The blood pressure is recorded directly: the artery is joined through the cannula and the citrate-filled tubing to the mercury manometer, and the float writes on the moving smoked paper.',
            'Each 5 mm above the zero line on the paper is 10 mmHg, because the float rises by half the difference between the two limbs.',
            'The heavy mercury damps the pulse: the mean pressure is recorded well, but the cardiac waves are smaller than the real pulse pressure.',
            'The writing points of the manometer, the tambour and the two markers are lined up in one vertical line, so that what happens on each trace at the same moment lies one above the other.',
            'Ghai joins the artery to the side tube of the outer limb and the bottle to its vertical tube, and makes the pressure by raising the bottle (to about 100 mmHg); Jain does it the other way round and uses the pump. The model follows Jain.',
            'Instead of the kymograph, the pressure and respiration can be recorded with transducers on a polyrite or student physiograph.',
        ],
        viva: [
            { q: 'Why is 3.8% sodium citrate used in the pressure system?', a: 'It is isotonic, and an anticoagulant: it keeps the blood that meets it in the cannula from clotting.' },
            { q: 'What happens if the pressure in the manometer is much higher, or much lower, than the arterial pressure when the artery is opened to it?', a: 'If it is higher, citrate runs into the artery. If the arterial pressure is higher, blood rushes into the cannula and towards the tubing of the manometer. So the system is first raised a little above the expected systolic pressure.' },
            { q: 'Why does a rise of 10 mmHg move the writing point only 5 mm?', a: 'The mercury rises 5 mm in one limb and falls 5 mm in the other. The 10 mm difference between the limbs is the pressure, but the float follows only one limb.' },
            { q: 'Why is the pulse pressure under-recorded by a mercury manometer?', a: 'The inertia of the heavy mercury column damps the rapid swings of each beat, so the cardiac waves are small. The mean pressure is shown correctly.' },
            { q: 'What keeps the writing point of the float against the paper?', a: 'A thread with a plumb hanging from the wire.' },
            { q: 'What tidal volume is set on the respirator?', a: 'About 200 mL for a dog, 100 mL for a cat and 50 mL for a rabbit, at 12–14 strokes a minute.' },
        ],
        source: `${JAIN}, Ch 69, pp. 329–332 and Fig. 69.1; ${GHAI}, Expt 4-18, pp. 345–346`,
        experiment: { view: 'bp-recording-3d', label: 'Recording BP & Respiration (3D)' },
    },    {
        id: 'sahli',
        name: 'Sahli\'s Haemoglobinometer',
        alsoCalled: 'Haemometer (Sahli type) · H.B. meter · acid haematin comparator',
        summary: 'Comparator, graduated tube, Hb pipette and stirrer for estimating haemoglobin by Sahli\'s acid haematin method.',
        usedFor: [
            'Estimating haemoglobin by Sahli\'s acid haematin method: 20 mm³ of blood is turned into brown acid haematin by N/10 HCl, then diluted with distilled water until its colour matches the brown glass standards; the level reached is the haemoglobin in g/dL.',
        ],
        parts: [
            { id: 'comparator', name: 'Comparator', note: 'A dark moulded block that holds the graduated tube between two glass standards, so the colour of the solution can be compared side by side with them. This is the common Indian "H.B. meter" pattern; the size is our own reading of makers\' photographs.' },
            { id: 'standards', name: 'Brown glass standards', note: 'Two rods of brown tinted glass, one on each side of the tube. Their colour is that of acid haematin made with N/10 HCl, which is why only N/10 HCl may be used: strong acid would give a colour the standard does not match.' },
            { id: 'opal', name: 'Opal glass', note: 'White opal glass behind the windows. Viewed against it, in good daylight, the tube and the standards are lit evenly and their colours are easier to compare.' },
            { id: 'tube', name: 'Graduated tube (Sahli\'s tube)', note: 'Graduated in g/dL from 2 to 24, one division being 0.2 g/dL, and in % from 10 to 140 on another face (here 100 % = 14.5 g/dL). Indian sets often come with this square tube; the round Sahli-Adams tube is graduated in the same way. N/10 HCl is put in up to the lowest mark, and the reading is taken at the lower meniscus. One tube stands in the comparator with acid haematin matched at 14.5 g/dL; a spare lies in front.' },
            { id: 'pipette', name: 'Haemoglobin pipette', note: 'A straight capillary pipette with a single mark at 20 mm³ (0.02 mL, "20 cmm"). It has no bulb, because blood is only measured in it, not diluted. Blood on the outside of the tip is wiped off before it is blown into the acid.' },
            { id: 'tubing', name: 'Rubber tubing and mouthpiece', note: 'For sucking blood up to the 20 mm³ mark and blowing it out into the acid. If the blood goes a little above the mark, tapping the pipette brings it back down (GK Pal); cotton wool is not used.' },
            { id: 'stirrer', name: 'Glass stirrer', note: 'A thin glass rod for mixing the blood with the acid and, later, with each drop of water. While matching, it is lifted above the solution but kept inside the tube: taking it out each time loses the solution clinging to it, and leaving it in the solution makes the colour look lighter.' },
            { id: 'dropper', name: 'Dropper', note: 'For adding distilled water drop by drop until the colours match. Tap water is not used, as its salts can make the solution turbid.' },
            { id: 'acid', name: 'N/10 HCl', note: 'Decinormal hydrochloric acid. It lyses the red cells and turns the haemoglobin into brown acid haematin; the mixture is left for about 10 minutes (CL Ghai: 6–8) for the conversion to be complete.' },
            { id: 'brush', name: 'Cleaning brush', note: 'For washing the graduated tube after use.' },
        ],
        facts: [
            'N/10 HCl converts haemoglobin into acid haematin, whose golden brown is easier to match by eye than the reds of haemoglobin.',
            'Only a little acid is taken (to the lowest mark), so that even very anaemic blood starts darker than the standard: dilution can only make the colour lighter.',
            'The colours seem to match over a range of dilutions, so readings just darker than, at, and just lighter than the match are averaged.',
            'Carboxyhaemoglobin, methaemoglobin and sulphaemoglobin are not converted to acid haematin, so the method misses them.',
            'Haemoglobin is reported in g/dL rather than "% of normal", as different methods take different values as 100 %.',
        ],
        viva: [
            { q: 'Why does the haemoglobin pipette have no bulb?', a: 'Blood is only measured in it, 20 mm³ to a single mark, not diluted in it as in the RBC and WBC pipettes.' },
            { q: 'Why is N/10 HCl filled only to the lowest mark?', a: 'With more acid, the solution of a very anaemic sample could already be paler than the standard, and no match would be possible.' },
            { q: 'Why is the mixture left for about 10 minutes before diluting?', a: 'Haemolysis and the formation of acid haematin take time; diluting too early gives a falsely low value.' },
            { q: 'Why distilled water and not tap water?', a: 'Salts in tap water can make the solution turbid and spoil the colour match.' },
            { q: 'Where is the reading taken?', a: 'At the lower meniscus, on the g/dL scale.' },
        ],
        source: `${PAL}, pp. 13–20; ${GHAI}, pp. 35–40; ${JAIN}, pp. 13–16`,
        experiment: { view: 'hb-estimation', label: 'Haemoglobin Estimation' },
    },
    {
        id: 'esr-tubes',
        name: 'Wintrobe & Westergren Tubes',
        alsoCalled: 'ESR tubes and stands · Westergren pipette · Wintrobe haematocrit tube',
        summary: 'The tubes and stands used for the erythrocyte sedimentation rate (ESR) and the packed cell volume (PCV).',
        usedFor: [
            'ESR: anticoagulated blood stands in a vertical tube for one hour, and the height of the clear plasma above the settled red cells is read, as "… mm 1st hour".',
            'PCV: the Wintrobe tube is also spun in a centrifuge, and the height of the packed red cells is read on its upward scale.',
        ],
        parts: [
            { id: 'westergren-tube', name: 'Westergren tube', note: 'A glass tube 300 mm long with a 2.5 mm bore, open at both ends, graduated from 0 to 200 mm down its lower two thirds. Blood with 3.8 % sodium citrate (4 : 1) is drawn up to 0. Three tubes show readings after an hour (6, 20 and 55 mm); these are examples.' },
            { id: 'seats', name: 'Rubber seats', note: 'The lower end of each tube is pressed into a rubber seat, which closes it so the blood cannot run out.' },
            { id: 'top-bar', name: 'Top bar and plugs', note: 'The bar across the top of the posts presses on the upper end of each tube and holds it upright. How it is sprung on these plastic stands is our own reading; the stands in the books have a screw cap over each place.' },
            { id: 'westergren-stand', name: 'Westergren stand', note: 'Holds the tubes exactly vertical: a tilted tube gives a falsely high ESR. The stands in the books have levelling screws and a spirit level for this.' },
            { id: 'wintrobe-tube', name: 'Wintrobe tube', note: 'A thick-walled tube about 110 mm long with a 3 mm bore and a flat bottom, graduated in mm over 10 cm, numbered 0 to 10 downwards for ESR and upwards for PCV. It is filled from the bottom up to 0 with a long-nozzled pipette, using blood with double oxalate. One tube shows an ESR of 15 mm after an hour.' },
            { id: 'pcv-tube', name: 'Wintrobe tube after centrifuging', note: 'After spinning: packed red cells at the bottom, a thin greyish-white buffy coat of white cells and platelets above them, and clear plasma on top. The PCV is the height of the red cell column on the upward scale, here 45 %.' },
            { id: 'wintrobe-stand', name: 'Wintrobe stand', note: 'A base with a socket for each tube and posts carrying a top bar, so the short tubes stand upright.' },
            { id: 'wintrobe-bar', name: 'Top bar with holes', note: 'Each tube stands through a hole in the bar, in a socket in the base.' },
            { id: 'pasteur', name: 'Long-nozzled Pasteur pipette', note: 'For filling the Wintrobe tube: the nozzle is taken to the bottom and withdrawn as the blood rises, so no air bubbles are trapped.' },
            { id: 'citrate', name: '3.8 % sodium citrate', note: 'The anticoagulant for the Westergren method, mixed 1 part to 4 parts of blood. Too much anticoagulant gives a falsely low ESR.' },
            { id: 'oxalate', name: 'Double oxalate', note: 'The anticoagulant for the Wintrobe method: ammonium oxalate swells the red cells and potassium oxalate shrinks them, so their volume is unchanged and the same sample serves for PCV.' },
        ],
        facts: [
            'Red cells settle because they are denser than plasma; rouleaux, favoured above all by fibrinogen, settle faster.',
            'In the hour there is about 10 minutes of rouleaux formation, about 40 minutes of steady sinking and about 10 minutes of packing, so a 30 minute reading cannot be doubled.',
            'The Westergren method is more sensitive than the Wintrobe: in its longer column the steady sinking can go on for longer.',
            'If the blood was filled above the 0 mark, the extra mm are added to the reading.',
        ],
        viva: [
            { q: 'How long is the Westergren tube, and what is its bore?', a: '300 mm long, with a 2.5 mm bore, graduated 0 to 200 mm.' },
            { q: 'Which way does each scale on the Wintrobe tube run?', a: 'Both cover 0 to 10 cm: the one numbered downwards from the top is for ESR, the one numbered upwards from the bottom is for PCV.' },
            { q: 'Why must the tube stand exactly vertical?', a: 'Tilting speeds up the settling and gives a falsely high ESR.' },
            { q: 'Why is double oxalate used for the Wintrobe method?', a: 'Its two oxalates have opposite effects on red cell volume, which cancel, so the same sample can be used for PCV.' },
            { q: 'How is the Wintrobe tube filled without trapping air?', a: 'With a long-nozzled Pasteur pipette taken to the bottom of the tube and withdrawn as it fills.' },
        ],
        source: `${PAL}, pp. 93–95; ${JAIN}, pp. 46–49; ${GHAI}, pp. 93–94`,
        experiment: { view: 'esr', label: 'Erythrocyte Sedimentation Rate' },
    },
];

export const instrumentById = (id: InstrumentId) => INSTRUMENTS.find(i => i.id === id)!;
