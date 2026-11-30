import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Text } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { LABEL_FONT_BOLD } from './labelFonts';

// The tubes and stands used for ESR and packed cell volume, of the common Indian pattern, modelled on makers'
// photographs (Abron Exports' ESR tube stand and Wintrobe stand; Apex Labs' and ARCSOL's Westergren stands and the
// Bio Tools Wintrobe stand, 300 × 130 × 140 mm, on Amazon.in), with the tubes' sizes from the books (GK Pal p. 94,
// AK Jain p. 46) and the Wintrobe tube's scale from ASTM E1047. Units are millimetres, y up, the bench at y = 0.
// Westergren stand on the left: a white base with a sloping front, six red rubber seats, two posts and a top bar
// pressing the upper ends of the six 300 mm tubes. Wintrobe stand on the right: a white base numbered 1 to 6, two
// black posts and a top bar with holes, the 110 mm tubes standing through it. In front: the long-nozzled filling
// pipette, 3.8 % sodium citrate and double oxalate.
// Our own reading: how the Westergren top bar holds each tube (drawn as a small sprung plug under the bar) could not
// be seen in the photographs, and the readings in the filled tubes are examples.

const HIGHLIGHT = '#3b82f6';
const WHITE = '#eceeee';
const PLASMA = '#f2cf6b', CELLS = '#7d0f17', BUFFY = '#e9e4da';

const W = { x: -150, base: 34, zt: -15, tubeLen: 300, r: 2.75, bore: 1.25, seatH: 9, slots: [-75, -45, -15, 15, 45, 75] };
const WI = { x: 160, base: 30, tubeLen: 110, r: 3.5, bore: 1.5, floor: 4, barY: 108, slots: [-75, -45, -15, 15, 45, 75] };

// Parts are tagged with userData.part; glass counts only when nothing solid is behind it
const partOf = (obj: THREE.Object3D | null): { part: string; glass?: boolean } | null => {
    for (let o = obj; o; o = o.parent) if (o.userData.part) return o.userData as { part: string; glass?: boolean };
    return null;
};
const pick = (e: ThreeEvent<PointerEvent | MouseEvent>): string | null => {
    const tagged = e.intersections.map(i => partOf(i.object)).filter((p): p is { part: string; glass?: boolean } => !!p);
    return (tagged.find(p => !p.glass) ?? tagged[0])?.part ?? null;
};

const glow = (lit: boolean) => (lit ? { emissive: HIGHLIGHT, emissiveIntensity: 0.45 } : {});
const Glass = ({ lit, opacity = 0.2 }: { lit: boolean; opacity?: number }) => (
    <meshPhysicalMaterial color={lit ? HIGHLIGHT : '#ffffff'} transparent opacity={lit ? 0.55 : opacity} roughness={0.04}
        clearcoat={1} envMapIntensity={1.5} side={THREE.DoubleSide} depthWrite={false} {...glow(lit)} />
);
const Solid = ({ lit, color, rough = 0.5, metal = 0 }: { lit: boolean; color: string; rough?: number; metal?: number }) => (
    <meshStandardMaterial color={lit ? HIGHLIGHT : color} roughness={rough} metalness={metal} {...glow(lit)} />
);
const Box = ({ x, y, z, children }: { x: [number, number]; y: [number, number]; z: [number, number]; children: React.ReactNode }) => (
    <mesh position={[(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2]}>
        <boxGeometry args={[x[1] - x[0], y[1] - y[0], z[1] - z[0]]} />
        {children}
    </mesh>
);
// A vertical cylinder from y0 to y1
const Rod = ({ at, y0, y1, r, seg = 24, children }: { at: [number, number]; y0: number; y1: number; r: number; seg?: number; children: React.ReactNode }) => (
    <mesh position={[at[0], (y0 + y1) / 2, at[1]]}>
        <cylinderGeometry args={[r, r, y1 - y0, seg]} />
        {children}
    </mesh>
);

// A moulded base: its side profile ([z, y] points, front to back) run along x from x0 to x1
const ProfileBase = ({ x0, x1, prof, children }: { x0: number; x1: number; prof: [number, number][]; children: React.ReactNode }) => {
    const geo = useMemo(() => {
        const shape = new THREE.Shape(prof.map(([z, y]) => new THREE.Vector2(-z, y)));
        const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: true, bevelSize: 1.2, bevelThickness: 1.2, bevelSegments: 2 });
        g.computeVertexNormals();
        return g;
    }, [x0, x1, prof]);
    return <mesh geometry={geo} position={[x0, 0, 0]} rotation={[0, Math.PI / 2, 0]}>{children}</mesh>;
};

// Printed scales, drawn once onto canvases at 10 px to the mm, to sit on a plane in front of a tube.
// Westergren: 0 to 200 mm downwards over the lower two thirds, a line every mm, numbered every 10 mm.
// Wintrobe: 100 mm in mm lines, numbered 0 to 10 (cm) downwards on the left for ESR and upwards on the right for PCV.
const scaleTexture = (() => {
    const cache: Partial<Record<'w' | 'wi', THREE.CanvasTexture>> = {};
    return (kind: 'w' | 'wi') => {
        const hit = cache[kind];
        if (hit) return hit;
        const len = kind === 'w' ? W.tubeLen : WI.tubeLen;
        const Wd = kind === 'w' ? 60 : 70, H = len * 10;
        const c = document.createElement('canvas');
        c.width = Wd; c.height = H;
        const g = c.getContext('2d')!;
        g.textBaseline = 'middle';
        if (kind === 'w') {
            g.strokeStyle = g.fillStyle = '#1f3c88';
            g.font = 'bold 22px sans-serif';
            for (let mm = 0; mm <= 200; mm++) {
                const y = H - (200 - mm) * 10;       // 0 at 200 mm above the bottom
                const long = mm % 10 === 0, mid = mm % 5 === 0;
                g.lineWidth = long ? 3 : 2;
                g.beginPath(); g.moveTo(2, y); g.lineTo(long ? 26 : mid ? 18 : 10, y); g.stroke();
                if (long) g.fillText(String(mm), 29, y);
            }
        } else {
            g.strokeStyle = g.fillStyle = '#d0661c';
            g.font = 'bold 17px sans-serif';
            const y0 = H - WI.floor * 10;            // the scale starts at the inner floor
            for (let mm = 0; mm <= 100; mm++) {
                const y = y0 - mm * 10;
                const long = mm % 10 === 0, mid = mm % 5 === 0;
                g.lineWidth = long ? 3 : 2;
                g.beginPath(); g.moveTo(20, y); g.lineTo(20 + (long ? 30 : mid ? 20 : 12), y); g.stroke();
                if (long) {
                    g.textAlign = 'right'; g.fillText(String(10 - mm / 10), 18, y);   // ESR, downwards from the top
                    g.textAlign = 'left'; g.fillText(String(mm / 10), 52, y);         // PCV, upwards from the bottom
                }
            }
        }
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        cache[kind] = t;
        return t;
    };
})();

// A column of liquid in a tube's bore, from y0 to y1
const Column = ({ at, y0, y1, r, color, lit }: { at: [number, number]; y0: number; y1: number; r: number; color: string; lit: boolean }) => (
    <Rod at={at} y0={y0} y1={y1} r={r} seg={16}>
        <meshPhysicalMaterial color={lit ? HIGHLIGHT : color} roughness={0.2} clearcoat={0.5} {...glow(lit)} />
    </Rod>
);

// One glass tube standing at (x, z) from y0, with its scale in front; `fill` lists liquid layers [from, to, colour]
// in mm above the tube's bottom
const GlassTube = ({ x, z, y0, len, r, bore, floor, scale, part, lit, fill = [] }: {
    x: number; z: number; y0: number; len: number; r: number; bore: number; floor: number; scale: 'w' | 'wi'; part: string; lit: boolean;
    fill?: [number, number, string][];
}) => {
    const tex = useMemo(() => scaleTexture(scale), [scale]);
    const sw = scale === 'w' ? 6 : 7;
    return (
        <group>
            <group userData={{ part, glass: true }}>
                <Rod at={[x, z]} y0={y0} y1={y0 + len} r={r}><Glass lit={lit} /></Rod>
                {floor > 0 && <Rod at={[x, z]} y0={y0} y1={y0 + floor} r={r - 0.2}><Glass lit={lit} opacity={0.45} /></Rod>}
            </group>
            <mesh position={[x, y0 + len / 2, z + r + 0.05]} userData={{ part }}>
                <planeGeometry args={[sw, len]} />
                <meshBasicMaterial map={tex} transparent color={lit ? HIGHLIGHT : '#ffffff'} depthWrite={false} />
            </mesh>
            {fill.length > 0 && (
                <group userData={{ part }}>
                    {fill.map(([a, b, color]) => <Column key={a} at={[x, z]} y0={y0 + a} y1={y0 + b} r={bore} color={color} lit={lit} />)}
                </group>
            )}
        </group>
    );
};

// A small glass bottle with a screw cap and a paper label
const Vial = ({ r, h, cap, label, contents, lit }: { r: number; h: number; cap: string; label: string; contents: { h: number; color: string }; lit: boolean }) => (
    <group>
        <group userData={{ glass: true }}>
            <Rod at={[0, 0]} y0={0} y1={h} r={r} seg={32}><Glass lit={lit} opacity={0.28} /></Rod>
        </group>
        <Rod at={[0, 0]} y0={1.5} y1={1.5 + contents.h} r={r - 1} seg={32}><Solid lit={lit} color={contents.color} rough={0.3} /></Rod>
        <Rod at={[0, 0]} y0={h} y1={h + 10} r={r * 0.62} seg={32}><Solid lit={lit} color={cap} /></Rod>
        <mesh position={[0, h * 0.45, 0]}>
            <cylinderGeometry args={[r + 0.1, r + 0.1, h * 0.42, 40, 1, true, -0.95, 1.9]} />
            <meshStandardMaterial color={lit ? HIGHLIGHT : '#f5f1e6'} roughness={0.8} side={THREE.DoubleSide} {...glow(lit)} />
        </mesh>
        <Text font={LABEL_FONT_BOLD} position={[0, h * 0.45, r + 0.35]} fontSize={r * 0.24} maxWidth={r * 1.5} textAlign="center"
            color="#1f2937" anchorX="center" anchorY="middle" lineHeight={1.1}>{label}</Text>
    </group>
);

export const ESRTubes: React.FC<{
    active: string | null;
    onHover: (id: string | null) => void;
    onSelect: (id: string) => void;
}> = ({ active, onHover, onSelect }) => {
    const lit = (id: string) => active === id;
    // Westergren: blood filled to the 0 mark (200 mm above the bottom); after an hour, clear plasma above the cells
    const wFill = (esr: number): [number, number, string][] => [[0, 200 - esr, CELLS], [200 - esr, 200, PLASMA]];
    const wReadings: Record<number, number> = { 0: 6, 1: 20, 2: 55 };
    // Wintrobe: one tube after an hour (ESR 15 mm), one after centrifuging (PCV 45 %, buffy coat, plasma)
    const wiTop = WI.floor + 100;
    const wiFills: Record<number, [number, number, string][]> = {
        0: [[WI.floor, wiTop - 15, CELLS], [wiTop - 15, wiTop, PLASMA]],
        1: [[WI.floor, WI.floor + 45, CELLS], [WI.floor + 45, WI.floor + 46.2, BUFFY], [WI.floor + 46.2, wiTop, PLASMA]],
    };
    const wSeatTop = W.base + 3;
    return (
        <group
            onPointerMove={e => { e.stopPropagation(); onHover(pick(e)); }}
            onPointerOut={() => onHover(null)}
            onClick={e => { e.stopPropagation(); const p = pick(e); if (p) onSelect(p); }}
        >
            {/* ================= Westergren stand ================= */}
            <group position={[W.x, 0, 0]}>
                <group userData={{ part: 'westergren-stand' }}>
                    <ProfileBase x0={-130} x1={130} prof={[[50, 2], [50, 10], [18, W.base], [-50, W.base], [-50, 2]]}>
                        <Solid lit={lit('westergren-stand')} color={WHITE} rough={0.45} />
                    </ProfileBase>
                    {/* Dark foot under the base */}
                    <Box x={[-129, 129]} y={[0, 2.5]} z={[-49, 49]}><Solid lit={lit('westergren-stand')} color="#2b2f5c" /></Box>
                    {[-118, 118].map(x => <Rod key={x} at={[x, W.zt]} y0={W.base} y1={360} r={4}><Solid lit={lit('westergren-stand')} color={WHITE} rough={0.35} /></Rod>)}
                </group>
                {/* Top bar, with a sprung plug over each place pressing on the tube's upper end */}
                <group userData={{ part: 'top-bar' }}>
                    <Box x={[-126, 126]} y={[352, 366]} z={[W.zt - 10, W.zt + 10]}><Solid lit={lit('top-bar')} color={WHITE} rough={0.4} /></Box>
                    {W.slots.map(x => (
                        <group key={x}>
                            <Rod at={[x, W.zt]} y0={343} y1={352} r={2.4}><Solid lit={lit('top-bar')} color="#c9ccce" metal={0.6} rough={0.3} /></Rod>
                            <Rod at={[x, W.zt]} y0={W.tubeLen + wSeatTop + 0.5} y1={343} r={4.2}><Solid lit={lit('top-bar')} color="#b3123a" rough={0.6} /></Rod>
                        </group>
                    ))}
                </group>
                {/* Red rubber seats for the lower ends */}
                <group userData={{ part: 'seats' }}>
                    {W.slots.map(x => <Rod key={x} at={[x, W.zt]} y0={W.base - 1} y1={W.base + W.seatH} r={5.5}><Solid lit={lit('seats')} color="#b3123a" rough={0.6} /></Rod>)}
                </group>
                {W.slots.map((x, i) => (
                    <GlassTube key={x} x={x} z={W.zt} y0={wSeatTop} len={W.tubeLen} r={W.r} bore={W.bore} floor={0} scale="w"
                        part="westergren-tube" lit={lit('westergren-tube')} fill={i in wReadings ? wFill(wReadings[i]) : []} />
                ))}
            </group>

            {/* ================= Wintrobe stand ================= */}
            <group position={[WI.x, 0, 0]}>
                <group userData={{ part: 'wintrobe-stand' }}>
                    <ProfileBase x0={-135} x1={135} prof={[[55, 2], [55, 12], [20, WI.base], [-55, WI.base], [-55, 2]]}>
                        <Solid lit={lit('wintrobe-stand')} color={WHITE} rough={0.45} />
                    </ProfileBase>
                    <Box x={[-134, 134]} y={[0, 2.5]} z={[-54, 54]}><Solid lit={lit('wintrobe-stand')} color="#1f2226" /></Box>
                    {[-118, 118].map(x => <Rod key={x} at={[x, 0]} y0={WI.base} y1={WI.barY + 6} r={4.5}><Solid lit={lit('wintrobe-stand')} color="#1b1d20" rough={0.35} metal={0.3} /></Rod>)}
                    {/* Numerals moulded on the sloping front */}
                    {WI.slots.map((x, i) => (
                        <Text key={x} font={LABEL_FONT_BOLD} position={[x, 23, 38.5]} rotation={[-Math.atan2(35, 18), 0, 0]} fontSize={11}
                            color={lit('wintrobe-stand') ? HIGHLIGHT : '#9aa0a5'} anchorX="center" anchorY="middle">{String(i + 1)}</Text>
                    ))}
                </group>
                {/* Top bar with a hole over each place; the tubes stand through it in sockets in the base */}
                <group userData={{ part: 'wintrobe-bar' }}>
                    <Box x={[-128, 128]} y={[WI.barY, WI.barY + 12]} z={[-12, 12]}><Solid lit={lit('wintrobe-bar')} color={WHITE} rough={0.4} /></Box>
                    {WI.slots.map(x => (
                        <mesh key={x} position={[x, WI.barY + 12.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                            <ringGeometry args={[WI.r + 0.2, WI.r + 1.6, 32]} />
                            <meshStandardMaterial color="#9da3a7" roughness={0.6} />
                        </mesh>
                    ))}
                    {WI.slots.map(x => (
                        <mesh key={`s${x}`} position={[x, WI.base + 1.3, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                            <ringGeometry args={[WI.r + 0.2, WI.r + 1.8, 32]} />
                            <meshStandardMaterial color="#9da3a7" roughness={0.6} />
                        </mesh>
                    ))}
                </group>
                {WI.slots.map((x, i) => (
                    <GlassTube key={x} x={x} z={0} y0={WI.base - 4} len={WI.tubeLen} r={WI.r} bore={WI.bore} floor={WI.floor} scale="wi"
                        part={i === 1 ? 'pcv-tube' : 'wintrobe-tube'} lit={lit(i === 1 ? 'pcv-tube' : 'wintrobe-tube')} fill={wiFills[i] ?? []} />
                ))}
            </group>

            {/* ================= In front ================= */}
            {/* Long-nozzled Pasteur pipette with a rubber teat, for filling the Wintrobe tube from the bottom up */}
            <group position={[60, 4, 124]} rotation={[0, 0.06, 0]}>
                <group userData={{ part: 'pasteur', glass: true }}>
                    <mesh position={[-35, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[3.6, 3.6, 70, 24]} />
                        <Glass lit={lit('pasteur')} opacity={0.3} />
                    </mesh>
                    <mesh position={[-76, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[3.6, 1.1, 12, 24]} />
                        <Glass lit={lit('pasteur')} opacity={0.3} />
                    </mesh>
                    <mesh position={[-147, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[1.1, 0.9, 130, 16]} />
                        <Glass lit={lit('pasteur')} opacity={0.35} />
                    </mesh>
                </group>
                <group userData={{ part: 'pasteur' }}>
                    <mesh position={[8, 0.8, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[4.4, 4.4, 14, 24]} />
                        <Solid lit={lit('pasteur')} color="#e0702a" rough={0.5} />
                    </mesh>
                    <mesh position={[22, 1.6, 0]} scale={[1.4, 1, 1]}>
                        <sphereGeometry args={[7.5, 24, 16]} />
                        <Solid lit={lit('pasteur')} color="#e0702a" rough={0.5} />
                    </mesh>
                </group>
            </group>
            <group position={[-20, 0, 92]} userData={{ part: 'citrate' }}>
                <Vial r={16} h={52} cap="#1d4ed8" label={'3.8% Sodium citrate'} contents={{ h: 30, color: '#dfe9ee' }} lit={lit('citrate')} />
            </group>
            <group position={[22, 0, 96]} userData={{ part: 'oxalate' }}>
                <Vial r={10} h={34} cap="#6b7280" label={'Double oxalate'} contents={{ h: 4, color: '#f7f7f5' }} lit={lit('oxalate')} />
            </group>
        </group>
    );
};
