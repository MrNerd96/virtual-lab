import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Text } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { LABEL_FONT_BOLD } from './labelFonts';

// Sahli's haemoglobinometer set of the common Indian pattern, modelled on makers' photographs (Abron Exports'
// "H.B. Meter (Sahli's) square tube type" set; Amazon.in listings of the same comparator): a black moulded comparator
// block on a wider base, its white label at the top, and three windows in its face, a brown glass standard in each
// side window and white opal glass behind the middle one, where the graduated tube stands; with a square graduated
// tube, the 20 mm³ haemoglobin pipette on yellow rubber tubing, a glass stirrer, a dropper with a red bulb, an amber
// bottle of N/10 HCl and a cleaning brush. Units are millimetres, y up, the bench at y = 0.
// Our own reading, as the photographs give no scale: the block is sized from the tube (about 11.5 cm long), and the
// spacing of the marks on the tube is our own (2 to 24 g/dL over its lower three quarters).

const HIGHLIGHT = '#3b82f6';
const PLASTIC = '#1d2124';
const HAEMATIN = '#7a3a12';                      // brown of acid haematin, and of the glass standards
const PCT_100 = 14.5;                            // g/dL shown as 100 % (as in the Haemoglobin Estimation practical)

// The comparator block
const BLOCK = { w: 44, d: 30, y0: 12, y1: 118 };
const BAND = { y0: 24, y1: 84 };                 // the windows
const SIDE = { x0: 9, x1: 17 };                  // side windows
const MID = 4.5;                                 // middle window and tube channel, x = ±4.5
const FRONT = 5;                                 // the windows are cut back to z = 5 (the face is at z = 15)
// The square graduated tube
const TUBE = { len: 115, out: 8, wall: 0.9 };
const markU = (g: number) => 10 + ((g - 2) / 22) * 85;   // height of a g/dL mark above the tube's bottom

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
const Glass = ({ lit, opacity = 0.22 }: { lit: boolean; opacity?: number }) => (
    <meshPhysicalMaterial color={lit ? HIGHLIGHT : '#ffffff'} transparent opacity={lit ? 0.55 : opacity} roughness={0.04}
        clearcoat={1} envMapIntensity={1.5} side={THREE.DoubleSide} depthWrite={false} {...glow(lit)} />
);
const Plastic = ({ lit, color = PLASTIC }: { lit: boolean; color?: string }) => (
    <meshStandardMaterial color={lit ? HIGHLIGHT : color} roughness={0.55} metalness={0.05} {...glow(lit)} />
);

// A box given by its x, y, z ranges
const Block = ({ x, y, z, children }: { x: [number, number]; y: [number, number]; z: [number, number]; children: React.ReactNode }) => (
    <mesh position={[(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2]}>
        <boxGeometry args={[x[1] - x[0], y[1] - y[0], z[1] - z[0]]} />
        {children}
    </mesh>
);

// A tube along a path of points
const Hose = ({ pts, r, children }: { pts: [number, number, number][]; r: number; children: React.ReactNode }) => {
    const geo = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 64, r, 12, false), [pts, r]);
    return <mesh geometry={geo}>{children}</mesh>;
};

// The two printed scales of the square tube, drawn once each onto a canvas (10 px to the mm): g/dL from 2 to 24 in
// divisions of 0.2 on one face, and % from 10 to 140 (100 % = 14.5 g/dL) on the next
const scaleTexture = (() => {
    const cache: Partial<Record<'g' | 'pct', THREE.CanvasTexture>> = {};
    return (kind: 'g' | 'pct') => {
        const hit = cache[kind];
        if (hit) return hit;
        const W = 70, H = TUBE.len * 10;
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d')!;
        const ink = kind === 'g' ? '#a86a00' : '#b4232c';
        g.strokeStyle = ink; g.fillStyle = ink; g.font = 'bold 26px sans-serif'; g.textBaseline = 'middle';
        const y = (gdl: number) => H - markU(gdl) * 10;
        const tick = (gdl: number, len: number, w: number) => { g.lineWidth = w; g.beginPath(); g.moveTo(0, y(gdl)); g.lineTo(len, y(gdl)); g.stroke(); };
        if (kind === 'g') {
            for (let i = 10; i <= 120; i++) { const v = i / 5; tick(v, i % 5 === 0 ? 30 : 16, i % 5 === 0 ? 3 : 2); }
            for (let v = 2; v <= 24; v += 2) g.fillText(String(v), 34, y(v));
            g.font = 'bold 22px sans-serif'; g.fillText('g/dL', 6, y(24) - 46);
        } else {
            for (let p = 10; p <= 140; p += 2) tick((p * PCT_100) / 100, p % 10 === 0 ? 30 : 16, p % 10 === 0 ? 3 : 2);
            for (let p = 20; p <= 140; p += 20) g.fillText(String(p), 33, y((p * PCT_100) / 100));
            g.font = 'bold 22px sans-serif'; g.fillText('%', 22, y((140 * PCT_100) / 100) - 40);
        }
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        cache[kind] = t;
        return t;
    };
})();

// The square graduated tube, standing on its bottom at the origin, its g/dL scale on the +z face and the % scale on
// the +x face; `fill` is the g/dL level reached by the acid haematin, if any
const SquareTube = ({ lit, fill }: { lit: boolean; fill?: number }) => {
    const gTex = useMemo(() => scaleTexture('g'), []);
    const pTex = useMemo(() => scaleTexture('pct'), []);
    const h = TUBE.out / 2, inner = h - TUBE.wall, L = TUBE.len;
    return (
        <group userData={{ part: 'tube', glass: true }}>
            {/* Four walls and the flat bottom */}
            {[[0, h - TUBE.wall / 2, TUBE.out, TUBE.wall], [0, -h + TUBE.wall / 2, TUBE.out, TUBE.wall]].map(([x, z, w, d], i) => (
                <Block key={`z${i}`} x={[x - w / 2, x + w / 2]} y={[0, L]} z={[z - d / 2, z + d / 2]}><Glass lit={lit} opacity={0.12} /></Block>
            ))}
            {[h - TUBE.wall / 2, -h + TUBE.wall / 2].map((x, i) => (
                <Block key={`x${i}`} x={[x - TUBE.wall / 2, x + TUBE.wall / 2]} y={[0, L]} z={[-inner, inner]}><Glass lit={lit} opacity={0.12} /></Block>
            ))}
            <Block x={[-inner, inner]} y={[0, 1.4]} z={[-inner, inner]}><Glass lit={lit} /></Block>
            {/* The scales, printed on the outside */}
            <mesh position={[0, L / 2, h + 0.02]}>
                <planeGeometry args={[7, L]} />
                <meshBasicMaterial map={gTex} transparent color={lit ? HIGHLIGHT : '#ffffff'} depthWrite={false} />
            </mesh>
            <mesh position={[h + 0.02, L / 2, 0]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[7, L]} />
                <meshBasicMaterial map={pTex} transparent color={lit ? HIGHLIGHT : '#ffffff'} depthWrite={false} />
            </mesh>
            {fill !== undefined && (
                <group userData={{ part: 'tube' }}>
                    <Block x={[-inner + 0.05, inner - 0.05]} y={[1.4, markU(fill)]} z={[-inner + 0.05, inner - 0.05]}>
                        <meshStandardMaterial color={lit ? HIGHLIGHT : HAEMATIN} roughness={0.35} {...glow(lit)} />
                    </Block>
                </group>
            )}
        </group>
    );
};

// The comparator: back block, the front cut into three windows, the channel for the tube, base and label
const Comparator = ({ lit, litStd, litOpal }: { lit: boolean; litStd: boolean; litOpal: boolean }) => {
    const hw = BLOCK.w / 2, hd = BLOCK.d / 2;
    const bars: [number, number][] = [[-hw, -SIDE.x1], [-SIDE.x0, -MID], [MID, SIDE.x0], [SIDE.x1, hw]];
    return (
        <group>
            <group userData={{ part: 'comparator' }}>
                {/* Base, wider than the block */}
                <Block x={[-34, 34]} y={[0, BLOCK.y0]} z={[-26, 26]}><Plastic lit={lit} /></Block>
                <Block x={[-hw - 2, hw + 2]} y={[BLOCK.y0, BLOCK.y0 + 2.5]} z={[-hd - 2, hd + 2]}><Plastic lit={lit} /></Block>
                {/* Back of the block, behind the windows */}
                <Block x={[-hw, hw]} y={[BLOCK.y0, BLOCK.y1]} z={[-hd, FRONT]}><Plastic lit={lit} /></Block>
                {/* Front: solid below and around the windows; above them it is open only for the tube's channel */}
                <Block x={[-hw, hw]} y={[BLOCK.y0, BAND.y0]} z={[FRONT, hd]}><Plastic lit={lit} /></Block>
                {bars.map(([a, b]) => <Block key={a} x={[a, b]} y={[BAND.y0, BAND.y1]} z={[FRONT, hd]}><Plastic lit={lit} /></Block>)}
                <Block x={[-hw, -MID]} y={[BAND.y1, BLOCK.y1]} z={[FRONT, hd]}><Plastic lit={lit} /></Block>
                <Block x={[MID, hw]} y={[BAND.y1, BLOCK.y1]} z={[FRONT, hd]}><Plastic lit={lit} /></Block>
                <Block x={[-MID, MID]} y={[BAND.y1, BLOCK.y1]} z={[hd - 1, hd]}><Plastic lit={lit} /></Block>
                {/* The label on the face */}
                <mesh position={[0, 101, hd + 0.3]}>
                    <planeGeometry args={[34, 30]} />
                    <meshStandardMaterial color={lit ? HIGHLIGHT : '#f4f4f2'} roughness={0.7} {...glow(lit)} />
                </mesh>
                {([['H.B.', 112, 5.4], ['METER', 106.6, 4.2], ["(SAHLI'S)", 102.2, 2.8], ['SQUARE', 98, 3.2], ['TUBE TYPE', 94, 3.2], ['(UNBREAKABLE)', 90.2, 2.3]] as [string, number, number][]).map(([s, y, size]) => (
                    <Text key={s} font={LABEL_FONT_BOLD} position={[0, y, hd + 0.5]} fontSize={size} color="#111418" anchorX="center" anchorY="middle">{s}</Text>
                ))}
            </group>
            {/* White opal glass at the back of the windows */}
            <mesh position={[0, (BAND.y0 + BAND.y1) / 2, FRONT + 0.05]} userData={{ part: 'opal' }}>
                <planeGeometry args={[2 * SIDE.x1, BAND.y1 - BAND.y0]} />
                <meshStandardMaterial color={litOpal ? HIGHLIGHT : '#f7f6f1'} roughness={0.35} emissive={litOpal ? HIGHLIGHT : '#ffffff'} emissiveIntensity={litOpal ? 0.45 : 0.12} />
            </mesh>
            {/* The brown glass standards, one in each side window */}
            <group userData={{ part: 'standards' }}>
                {[-1, 1].map(s => (
                    <mesh key={s} position={[s * (SIDE.x0 + SIDE.x1) / 2, (BAND.y0 + BAND.y1) / 2, 10]}>
                        <cylinderGeometry args={[3.2, 3.2, BAND.y1 - BAND.y0 + 2, 24]} />
                        <meshPhysicalMaterial color={litStd ? HIGHLIGHT : HAEMATIN} roughness={0.12} clearcoat={1} {...glow(litStd)} />
                    </mesh>
                ))}
            </group>
        </group>
    );
};

export const SahliHaemoglobinometer: React.FC<{
    active: string | null;
    onHover: (id: string | null) => void;
    onSelect: (id: string) => void;
}> = ({ active, onHover, onSelect }) => {
    const lit = (id: string) => active === id;
    // The pipette lies along x, its tip on the left; the rubber tubing runs on from its top end and loops back
    const PIP = { x0: -52, x1: 58, z: 62, r: 2.6 };
    const hosePts = useMemo<[number, number, number][]>(() => [
        [PIP.x1 - 6, PIP.r, PIP.z], [PIP.x1 + 18, 2.4, PIP.z + 2], [96, 2.4, 56], [112, 2.4, 34], [108, 2.4, 12], [90, 2.4, 2], [72, 2.4, 6],
    ], [PIP.x1, PIP.r, PIP.z]);
    const dropAt: [number, number, number] = [-112, 5, 38];
    return (
        <group
            onPointerMove={e => { e.stopPropagation(); onHover(pick(e)); }}
            onPointerOut={() => onHover(null)}
            onClick={e => { e.stopPropagation(); const p = pick(e); if (p) onSelect(p); }}
        >
            <Comparator lit={lit('comparator')} litStd={lit('standards')} litOpal={lit('opal')} />

            {/* One tube standing in the comparator with acid haematin matched at 14.5 g/dL, a spare lying in front */}
            <group position={[0, BAND.y0, 10]}><SquareTube lit={lit('tube')} fill={PCT_100} /></group>
            <group position={[-55, TUBE.out / 2, 92]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]}><SquareTube lit={lit('tube')} /></group>

            {/* Haemoglobin pipette: a straight thick-walled capillary, no bulb, one mark at 20 mm³ */}
            <group userData={{ part: 'pipette', glass: true }}>
                <mesh position={[(PIP.x0 + PIP.x1) / 2 + 3, PIP.r, PIP.z]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[PIP.r, PIP.r, PIP.x1 - PIP.x0 - 6, 24]} />
                    <Glass lit={lit('pipette')} opacity={0.3} />
                </mesh>
                <mesh position={[PIP.x0 + 3, PIP.r, PIP.z]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[PIP.r, 0.8, 6, 24]} />
                    <Glass lit={lit('pipette')} opacity={0.3} />
                </mesh>
            </group>
            <group userData={{ part: 'pipette' }}>
                {/* The fine bore, and the etched ring at 20 mm³ with its figure */}
                <mesh position={[(PIP.x0 + PIP.x1) / 2, PIP.r, PIP.z]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.35, 0.35, PIP.x1 - PIP.x0, 8]} />
                    <meshStandardMaterial color={lit('pipette') ? HIGHLIGHT : '#c9d3d8'} roughness={0.3} {...glow(lit('pipette'))} />
                </mesh>
                <mesh position={[PIP.x0 + 34, PIP.r, PIP.z]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[PIP.r + 0.05, PIP.r + 0.05, 0.5, 24]} />
                    <meshBasicMaterial color={lit('pipette') ? HIGHLIGHT : '#1e3a8a'} />
                </mesh>
                <Text font={LABEL_FONT_BOLD} position={[PIP.x0 + 42, PIP.r * 2 + 0.05, PIP.z]} rotation={[-Math.PI / 2, 0, 0]} fontSize={2.6}
                    color={lit('pipette') ? HIGHLIGHT : '#1e3a8a'} anchorX="center" anchorY="middle">20 cmm</Text>
            </group>
            <group userData={{ part: 'tubing' }}>
                <Hose pts={hosePts} r={2.4}><meshStandardMaterial color={lit('tubing') ? HIGHLIGHT : '#d8b45c'} roughness={0.5} {...glow(lit('tubing'))} /></Hose>
                {/* Mouthpiece */}
                <mesh position={[66, 2.6, 6.8]} rotation={[0, 0, Math.PI / 2 - 0.15]}>
                    <cylinderGeometry args={[2.2, 2.9, 12, 20]} />
                    <meshStandardMaterial color={lit('tubing') ? HIGHLIGHT : '#f2f2ee'} roughness={0.4} {...glow(lit('tubing'))} />
                </mesh>
            </group>

            {/* Glass stirrer: a thin rod with a small flattened end */}
            <group userData={{ part: 'stirrer', glass: true }} position={[10, 1.6, 104]} rotation={[0, 0.08, 0]}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[1.3, 1.3, 140, 16]} />
                    <Glass lit={lit('stirrer')} opacity={0.4} />
                </mesh>
                <mesh position={[-70, 0, 0]} scale={[1, 0.55, 1.6]}>
                    <sphereGeometry args={[2.4, 16, 12]} />
                    <Glass lit={lit('stirrer')} opacity={0.4} />
                </mesh>
            </group>

            {/* Dropper (for distilled water): glass tube with a red rubber bulb */}
            <group position={dropAt}>
                <group userData={{ part: 'dropper', glass: true }}>
                    <mesh position={[18, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[3.4, 3.4, 40, 20]} />
                        <Glass lit={lit('dropper')} opacity={0.3} />
                    </mesh>
                    <mesh position={[44, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[3.4, 1, 12, 20]} />
                        <Glass lit={lit('dropper')} opacity={0.3} />
                    </mesh>
                </group>
                <group userData={{ part: 'dropper' }}>
                    <mesh position={[-6, 0.6, 0]} scale={[1.35, 1, 1]}>
                        <sphereGeometry args={[6.2, 24, 16]} />
                        <meshStandardMaterial color={lit('dropper') ? HIGHLIGHT : '#c8202b'} roughness={0.45} {...glow(lit('dropper'))} />
                    </mesh>
                    <mesh position={[1, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[4.2, 4.2, 6, 20]} />
                        <meshStandardMaterial color={lit('dropper') ? HIGHLIGHT : '#c8202b'} roughness={0.45} {...glow(lit('dropper'))} />
                    </mesh>
                </group>
            </group>

            {/* Amber bottle of N/10 HCl with a white screw cap */}
            <group position={[-68, 0, -8]} userData={{ part: 'acid' }}>
                <Bottle lit={lit('acid')} />
            </group>

            {/* Cleaning brush for the tube: twisted wire handle and a tuft of bristles */}
            <group position={[40, 3, 124]} rotation={[0, -0.12, 0]} userData={{ part: 'brush' }}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.7, 0.7, 110, 8]} />
                    <meshStandardMaterial color={lit('brush') ? HIGHLIGHT : '#9aa3a8'} metalness={0.7} roughness={0.35} {...glow(lit('brush'))} />
                </mesh>
                <mesh position={[-48, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[3, 3, 26, 14]} />
                    <meshStandardMaterial color={lit('brush') ? HIGHLIGHT : '#e8e2d4'} roughness={1} {...glow(lit('brush'))} />
                </mesh>
                <mesh position={[54, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[3.2, 0.7, 8, 20]} />
                    <meshStandardMaterial color={lit('brush') ? HIGHLIGHT : '#9aa3a8'} metalness={0.7} roughness={0.35} {...glow(lit('brush'))} />
                </mesh>
            </group>
        </group>
    );
};

// Amber glass bottle: turned body and shoulder, white screw cap and a paper label
const Bottle = ({ lit }: { lit: boolean }) => {
    const body = useMemo(() => new THREE.LatheGeometry([
        [0, 0], [14, 0], [15, 1.5], [15, 38], [13.5, 43], [8, 47], [7, 48], [7, 52], [0, 52],
    ].map(([r, y]) => new THREE.Vector2(r, y)), 40), []);
    return (
        <group>
            <mesh geometry={body}>
                <meshPhysicalMaterial color={lit ? HIGHLIGHT : '#5a2c08'} roughness={0.1} clearcoat={1} {...glow(lit)} />
            </mesh>
            <mesh position={[0, 58, 0]}>
                <cylinderGeometry args={[8.6, 8.6, 12, 32]} />
                <meshStandardMaterial color={lit ? HIGHLIGHT : '#f5f5f2'} roughness={0.5} {...glow(lit)} />
            </mesh>
            <mesh position={[0, 20, 0]}>
                <cylinderGeometry args={[15.12, 15.12, 18, 40, 1, true, -0.9, 1.8]} />
                <meshStandardMaterial color={lit ? HIGHLIGHT : '#f1ecdf'} roughness={0.8} side={THREE.DoubleSide} {...glow(lit)} />
            </mesh>
            <Text font={LABEL_FONT_BOLD} position={[0, 20, 15.3]} fontSize={3.6} color="#1f2937" anchorX="center" anchorY="middle">N/10 HCl</Text>
        </group>
    );
};
