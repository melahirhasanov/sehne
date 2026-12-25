'use client';

import { useMemo, useRef } from 'react';
import { BufferAttribute, CanvasTexture, CatmullRomCurve3, DoubleSide, ExtrudeGeometry, type Group, MathUtils, type Mesh, type MeshBasicMaterial, type MeshStandardMaterial, PlaneGeometry, Shape, type ShaderMaterial, type SpotLight, TubeGeometry, Vector3 } from 'three';
import { TOKENS } from '@/lib/theme';
import type { PropKind } from '@/lib/stage-kind';
import { beamMaterial } from './beam';
import type { Progress } from './progress';
import type { SceneControls } from './stage';
import { StageCanvas } from './stage-canvas';
import { useSettle } from './use-settle';

const BRASS = <meshStandardMaterial color="#d79a45" roughness={0.36} metalness={0.5} />;
const DARK = <meshStandardMaterial color="#1c0b0a" roughness={0.55} />;
const { smoothstep, lerp } = MathUtils;

const W = 2.1;
const H = 2.9;
const THICK = 0.26;
/** Səhifənin en kəsiyi: kötüyün yanında batır, ortada qabarır. */
const swell = (u: number) => THICK * (0.45 + 0.75 * Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.62) - 0.32 * u * u);

function pageTexture(signed: boolean) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [512, 704];
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff1dc';
  context.fillRect(0, 0, 512, 704);
  context.fillStyle = '#7d5a4d';
  // Mətn yerinə zolaqlar: uydurma cümlə yazmırıq.
  for (let line = 0; line < (signed ? 7 : 21); line++) {
    const last = line % 6 === 5;
    context.fillRect(70, 84 + line * 27, last ? 210 : 350 + ((line * 53) % 24), 7);
  }
  return new CanvasTexture(canvas);
}

function useBook() {
  return useMemo(() => {
    const steps = 18;
    const outline = new Shape().moveTo(0, 0).lineTo(W, 0);
    for (let i = steps; i >= 0; i--) outline.lineTo((i / steps) * W, swell(i / steps));
    const block = new ExtrudeGeometry(outline, { depth: H, bevelEnabled: false, curveSegments: 1 });
    block.translate(0, 0, -H / 2);
    const page = new PlaneGeometry(W, H, steps, 1);
    page.rotateX(-Math.PI / 2);
    page.translate(W / 2, 0, 0);
    const position = page.attributes.position!;
    for (let i = 0; i < position.count; i++) position.setY(i, swell(position.getX(i) / W) + 0.004);
    page.computeVertexNormals();
    // Sol səhifə güzgü kimi çevriləndə yazı tərsinə düşməsin.
    const mirrored = page.clone();
    const uv = mirrored.attributes.uv!;
    mirrored.setAttribute('uv', new BufferAttribute(Float32Array.from({ length: uv.count * 2 }, (_, i) => (i % 2 ? uv.getY(i >> 1) : 1 - uv.getX(i >> 1))), 2));
    const points = [[0.42, 0.62], [0.62, 0.3], [0.7, 0.74], [0.86, 0.42], [0.98, 0.62], [1.1, 0.5], [1.2, 0.64], [1.34, 0.36], [1.42, 0.66], [1.62, 0.5], [1.82, 0.56]].map(([x, z]) => new Vector3(x, swell(x! / W) + 0.012, z! + 0.1));
    const curve = new CatmullRomCurve3(points);
    return { block, page, mirrored, curve, ink: new TubeGeometry(curve, 160, 0.012, 5), text: pageTexture(false), title: pageTexture(true) };
  }, []);
}

function Half({ left, book }: { left?: boolean; book: ReturnType<typeof useBook> }) {
  return (
    <group scale-x={left ? -1 : 1}>
      <mesh position={[W / 2 + 0.03, -0.03, 0]}><boxGeometry args={[W + 0.14, 0.06, H + 0.16]} /><meshStandardMaterial color="#b01e38" roughness={0.7} side={DoubleSide} /></mesh>
      <mesh geometry={book.block}><meshStandardMaterial color="#f0dcc0" roughness={0.95} side={DoubleSide} /></mesh>
      <mesh geometry={left ? book.mirrored : book.page}><meshStandardMaterial map={left ? book.text : book.title} roughness={0.95} side={DoubleSide} /></mesh>
    </group>
  );
}

/** İmza günü: kitab açılır, qələm imza atır. */
function Book({ progress }: { progress: Progress }) {
  const root = useRef<Group>(null);
  const cover = useRef<Group>(null);
  const ink = useRef<Mesh<TubeGeometry>>(null);
  const pen = useRef<Group>(null);
  const book = useBook();
  useSettle(progress, (p) => {
    const open = smoothstep(p, 0, 0.62);
    const write = MathUtils.clamp((p - 0.6) / 0.4, 0, 1);
    if (cover.current) cover.current.rotation.z = -Math.PI * (1 - open);
    // Bağlı kitab ortada durur, açılanda sağ yarısı sürüşür.
    if (root.current) root.current.position.x = lerp(-W / 2, 0, open);
    const shape = ink.current?.geometry;
    if (shape?.index) shape.setDrawRange(0, Math.floor((shape.index.count * write) / 30) * 30);
    if (pen.current) {
      book.curve.getPoint(write, pen.current.position);
      const lift = 1 - smoothstep(p, 0.45, 0.62);
      pen.current.position.y += lift * 1.4;
      pen.current.position.x += lift * 1.2;
    }
  });
  return (
    <group rotation-y={-0.3} position-y={-0.5}>
      <group ref={root}>
        <Half book={book} />
        <group ref={cover} position-y={THICK * 0.5}><group position-y={-THICK * 0.5}><Half left book={book} /></group></group>
        <mesh ref={ink} geometry={book.ink}><meshBasicMaterial color="#36070f" /></mesh>
        <group ref={pen}>
          <group rotation={[0.55, 0, -0.5]}>
            <mesh position-y={0.13} rotation-x={Math.PI}><coneGeometry args={[0.06, 0.26, 12]} />{BRASS}</mesh>
            <mesh position-y={0.42}><cylinderGeometry args={[0.095, 0.065, 0.34, 20]} />{DARK}</mesh>
            <mesh position-y={0.62}><cylinderGeometry args={[0.105, 0.1, 0.07, 20]} />{BRASS}</mesh>
            <mesh position-y={1.35}><cylinderGeometry args={[0.07, 0.105, 1.42, 20]} />{DARK}</mesh>
          </group>
        </group>
      </group>
      <mesh position-y={-0.12}><boxGeometry args={[9, 0.12, 5.4]} /><meshStandardMaterial color="#6d351f" roughness={0.6} /></mesh>
    </group>
  );
}

const RIBS = Array.from({ length: 13 }, (_, index) => (index - 6) / 6.6);

/** Söhbət və seminar: köhnə səhnə mikrofonu işığa çevrilir. */
function Mic({ progress }: { progress: Progress }) {
  const head = useRef<Group>(null);
  const light = useRef<SpotLight>(null);
  const cone = useMemo(() => beamMaterial('#ffd9a0', 0), []);
  const beam = useRef<Mesh<never, ShaderMaterial>>(null);
  useSettle(progress, (p) => {
    const on = smoothstep(p, 0.1, 0.8);
    if (head.current) {
      head.current.rotation.set(lerp(0.25, -0.1, on), lerp(-1.25, -0.32, on), 0);
      head.current.position.y = lerp(-0.7, 0.45, on);
    }
    if (light.current) light.current.intensity = lerp(8, 130, on);
    if (beam.current) beam.current.material.uniforms.uPower!.value = on * 1.1;
  });
  return (
    <>
      <spotLight ref={light} position={[-3.4, 5.4, 4]} color="#ffd9a0" angle={0.5} penumbra={0.8} decay={1.6} />
      <mesh ref={beam as never} material={cone} position={[-1.7, 2.8, 0.2]} rotation-z={-0.56}><coneGeometry args={[1.9, 7, 40, 1, true]} /></mesh>
      <group ref={head}>
        <mesh scale={[0.84, 1, 0.66]}><capsuleGeometry args={[0.86, 0.75, 10, 32]} /><meshStandardMaterial color="#14080a" roughness={0.8} /></mesh>
        {RIBS.map((y) => {
          // Halqanın eni kapsulun yan xəttini izləyir.
          const over = Math.max(0, Math.abs(y * 1.24) - 0.375);
          const radius = Math.sqrt(Math.max(0.04, 0.9 * 0.9 - over * over));
          return <mesh key={y} position-y={y * 1.24} rotation-x={Math.PI / 2} scale={[0.84, 0.66, 1]}><torusGeometry args={[radius, 0.05, 8, 40]} />{BRASS}</mesh>;
        })}
        {[-0.3, 0, 0.3].map((x) => <mesh key={x} position={[x, 0, 0]} scale={[0.05, 1, 0.71 - Math.abs(x) * 0.12]}><capsuleGeometry args={[0.9, 0.75, 8, 24]} />{BRASS}</mesh>)}
        <mesh scale={[0.88, 1, 0.7]}><cylinderGeometry args={[0.93, 0.93, 0.2, 40]} />{BRASS}</mesh>
        <mesh position-y={-1.42}><cylinderGeometry args={[0.24, 0.3, 0.42, 24]} />{BRASS}</mesh>
        <mesh position-y={-4.2}><cylinderGeometry args={[0.1, 0.1, 5.4, 16]} />{DARK}</mesh>
      </group>
    </>
  );
}

const CANS = [-2.7, -0.9, 0.9, 2.7];
const CAN_COLORS = ['#ffbd5c', '#ff8a6b', '#ffd9a0', '#ff8a6b'];

/** Konsert: işıqlar bir-bir yanır və yelpik kimi açılır. */
function Lights({ progress }: { progress: Progress }) {
  const cans = useRef<Group>(null);
  const beams = useMemo(() => CAN_COLORS.map((color) => beamMaterial(color, 0)), []);
  const pools = useRef<Group>(null);
  useSettle(progress, (p) => {
    CANS.forEach((x, index) => {
      const on = smoothstep(p, index * 0.14, index * 0.14 + 0.5);
      const can = cans.current?.children[index] as Group | undefined;
      const aim = lerp(0, x * 0.13, on);
      if (can) {
        can.rotation.z = aim;
        const beam = can.getObjectByName('beam') as Mesh<never, ShaderMaterial> | undefined;
        const lens = can.getObjectByName('lens') as Mesh<never, MeshBasicMaterial> | undefined;
        if (beam) beam.material.uniforms.uPower!.value = on * 1.24;
        lens?.material.color.set(CAN_COLORS[index]!).multiplyScalar(0.12 + on);
      }
      const pool = pools.current?.children[index] as Mesh<never, MeshStandardMaterial> | undefined;
      if (pool) {
        pool.position.x = x + Math.sin(aim) * 5.2;
        pool.material.opacity = on * 0.42;
      }
    });
  });
  return (
    <group position-y={0.35}>
      {[2.62, 2.98].map((y) => <mesh key={y} position-y={y} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.045, 0.045, 9, 8]} />{BRASS}</mesh>)}
      {Array.from({ length: 15 }, (_, index) => <mesh key={index} position={[(index - 7) * 0.6, 2.8, 0]} rotation-z={index % 2 ? 0.95 : -0.95}><cylinderGeometry args={[0.022, 0.022, 0.62, 5]} />{BRASS}</mesh>)}
      <group ref={cans}>
        {CANS.map((x, index) => (
          <group key={x} position={[x, 2.4, 0.1]}>
            <mesh position-y={-0.3} rotation-x={-0.12}><cylinderGeometry args={[0.26, 0.38, 0.72, 28]} />{DARK}</mesh>
            <mesh position-y={-0.1}><torusGeometry args={[0.42, 0.03, 8, 28, Math.PI]} />{BRASS}</mesh>
            <mesh name="lens" position={[0, -0.67, 0.045]} rotation-x={-0.12}><cylinderGeometry args={[0.35, 0.35, 0.02, 28]} /><meshBasicMaterial color="#000" /></mesh>
            <mesh name="beam" material={beams[index]} position-y={-3.1}><coneGeometry args={[1.15, 4.9, 40, 1, true]} /></mesh>
          </group>
        ))}
      </group>
      <group ref={pools}>
        {CANS.map((x, index) => <mesh key={x} position={[x, -2.98, 0]} rotation-x={-Math.PI / 2} scale={[1.2, 0.95, 1]}><circleGeometry args={[1, 40]} /><meshBasicMaterial color={CAN_COLORS[index]!} transparent opacity={0} depthWrite={false} /></mesh>)}
      </group>
      <mesh position-y={-3.06}><boxGeometry args={[10, 0.12, 4]} /><meshStandardMaterial color="#6d351f" roughness={0.55} /></mesh>
      <mesh position={[0, 0.4, -3]}><planeGeometry args={[18, 9]} /><meshStandardMaterial color="#7a1a28" roughness={1} /></mesh>
    </group>
  );
}

const CAMERA: Record<PropKind, { position: [number, number, number]; fov: number; aim: [number, number, number] }> = {
  book: { position: [0, 4.6, 4.7], fov: 40, aim: [0, -0.35, 0.1] },
  mic: { position: [0, 0.4, 6.2], fov: 38, aim: [0, 0.2, 0] },
  lights: { position: [0, -0.6, 9.6], fov: 40, aim: [0, 0.2, 0] },
};

export default function PropScene({ kind, progress, ...controls }: SceneControls & { kind: PropKind; progress: Progress }) {
  const { position, fov, aim } = CAMERA[kind];
  return (
    <StageCanvas {...controls} still camera={{ position, fov, near: 0.5, far: 40 }} onCreated={({ camera }) => camera.lookAt(...aim)}>
      <color attach="background" args={[TOKENS.dark.surface]} />
      <hemisphereLight args={['#ffd0bd', '#6b1626', 1.7]} />
      <directionalLight position={[3, 6, 4]} color="#ffe0b8" intensity={kind === 'mic' ? 1.4 : 2.4} />
      <directionalLight position={[-5, 2, 3]} color="#ff9d86" intensity={0.8} />
      {kind === 'book' ? <Book progress={progress} /> : kind === 'mic' ? <Mic progress={progress} /> : <Lights progress={progress} />}
    </StageCanvas>
  );
}
