import { useEffect } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { HIDDEN } from './AutoBatch';

// OrbitControls zooms by a fixed fraction of the distance to its target, so near the target each step of the wheel
// gets smaller and the camera can never pass it. Before each step this moves the target, along the line the camera
// looks down (so the view does not turn), to the depth of whatever is under the cursor; each step is then a fraction
// of the distance to what is being zoomed into, and zoomToCursor carries the camera towards it. Over empty space the
// target is left where it is. Put it inside a Canvas whose OrbitControls has makeDefault.
export const ZoomToPoint = () => {
    const camera = useThree(s => s.camera);
    const scene = useThree(s => s.scene);
    const gl = useThree(s => s.gl);
    const controls = useThree(s => s.controls) as unknown as { target: THREE.Vector3 } | null;

    useEffect(() => {
        if (!controls) return;
        const el = gl.domElement;
        const ray = new THREE.Raycaster();
        ray.layers.enable(HIDDEN);          // meshes that AutoBatch has merged are drawn from there
        const ndc = new THREE.Vector2();
        const fwd = new THREE.Vector3();
        // A wheel turn sends many events; look again only when the cursor has moved or after a pause
        let lastAt = 0, lastX = NaN, lastY = NaN;
        const onWheel = (e: WheelEvent) => {
            const now = performance.now();
            if (now - lastAt < 120 && Math.abs(e.clientX - lastX) < 4 && Math.abs(e.clientY - lastY) < 4) return;
            lastAt = now; lastX = e.clientX; lastY = e.clientY;
            const r = el.getBoundingClientRect();
            ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
            ray.setFromCamera(ndc, camera);
            const hit = ray.intersectObjects(scene.children, true).find(h => h.object.visible && (h.object as THREE.Mesh).isMesh);
            if (!hit) return;
            camera.getWorldDirection(fwd);
            const depth = hit.point.clone().sub(camera.position).dot(fwd);
            if (depth > camera.near * 2) controls.target.copy(camera.position).addScaledVector(fwd, depth);
        };
        // In the capture phase, so it runs before OrbitControls' own wheel handler on the same element
        el.addEventListener('wheel', onWheel, { capture: true, passive: true });
        return () => el.removeEventListener('wheel', onWheel, { capture: true });
    }, [camera, scene, gl, controls]);
    return null;
};
