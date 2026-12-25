'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { type BufferGeometry, CanvasTexture, ExtrudeGeometry, type Group, MathUtils, Shape, ShapeGeometry, SRGBColorSpace } from 'three';
import { TOKENS } from '@/lib/theme';
import { drawLines, fitText, loadFonts, loadImage, setFont } from './draw';
import type { SceneControls } from './stage';
import { StageCanvas } from './stage-canvas';

export type TicketFace = { title: string; day: string; holder: string; type: string; brand: string; qr: string | null };
/** Bucaq hədəfi: sürükləmə və düymə bunu dəyişir, səhnə yumşaq çatır. */
export type Turn = { yaw: number; pitch: number; wake: () => void };

const W = 4.6;
const H = 2;
const DEPTH = 0.05;
/** Cırılan hissənin xətti, sağ kənardan. */
const STUB = 1.55;
const SCALE = 340;
const { light, dark } = TOKENS;

function canvasOf() {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [W * SCALE, H * SCALE];
  const context = canvas.getContext('2d')!;
  context.textBaseline = 'top';
  return { canvas, context, w: canvas.width, h: canvas.height, stub: (W - STUB) * SCALE };
}

function perforation(context: CanvasRenderingContext2D, x: number, h: number, color: string) {
  context.strokeStyle = color;
  context.lineWidth = 5;
  context.setLineDash([4, 18]);
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(x, 60);
  context.lineTo(x, h - 60);
  context.stroke();
}

async function drawFront({ title, day, holder, type, qr }: TicketFace) {
  const [code] = await Promise.all([qr ? loadImage(qr) : null, loadFonts(title + day + holder + type)]);
  const { canvas, context, w, h, stub } = canvasOf();
  const pad = 64;
  context.fillStyle = light.bg;
  context.fillRect(0, 0, w, h);
  context.fillStyle = light.accent;
  context.fillRect(0, 0, 24, h);
  const width = stub - pad * 2;
  const { size, lines } = fitText(context, title, { width, height: 290, from: 150, to: 52, face: 'display', weight: 800, leading: 1 });
  drawLines(context, lines, pad, 48, size);
  context.fillStyle = light.ink;
  setFont(context, 'body', 44, 600);
  context.fillText(day, pad, h - 260, width);
  const name = fitText(context, holder, { width, height: 70, from: 60, to: 28, face: 'body', weight: 700, leading: 1.1 });
  context.fillText(name.lines[0] ?? '', pad, h - 190, width);
  context.fillStyle = light.muted;
  setFont(context, 'body', 38, 500);
  context.fillText(type, pad, h - 104, width);
  perforation(context, stub, h, light.line);
  if (code) {
    const side = w - stub - 100;
    context.fillStyle = '#ffffff';
    context.fillRect(stub + 50, (h - side) / 2, side, side);
    context.imageSmoothingEnabled = false;
    context.drawImage(code, stub + 50, (h - side) / 2, side, side);
  }
  return canvas;
}

async function drawBack({ brand }: TicketFace) {
  await loadFonts(brand);
  const { canvas, context, w, h, stub } = canvasOf();
  // Pərdənin büküşləri: açıq və tünd şaquli zolaqlar.
  const folds = context.createLinearGradient(0, 0, w, 0);
  for (let i = 0; i <= 34; i++) folds.addColorStop(i / 34, i % 2 ? '#7c1026' : light.accent);
  context.fillStyle = folds;
  context.fillRect(0, 0, w, h);
  context.fillStyle = dark.accent;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  setFont(context, 'display', 260, 800);
  context.fillText(brand, (w + (w - stub)) / 2, h / 2, stub - 120);
  perforation(context, w - stub, h, dark.accent);
  return canvas;
}

function useTicketGeometry() {
  return useMemo(() => {
    const [x, y, cut] = [W / 2, H / 2, 0.13];
    const tear = x - STUB;
    const outline = new Shape();
    outline.moveTo(-x, -y).lineTo(tear - cut, -y).absarc(tear, -y, cut, Math.PI, 0, true).lineTo(x, -y);
    outline.lineTo(x, y).lineTo(tear + cut, y).absarc(tear, y, cut, 0, Math.PI, true).lineTo(-x, y).lineTo(-x, -y);
    const cover = (back: boolean): BufferGeometry => {
      const face = new ShapeGeometry(outline, 16);
      const uv = face.attributes.uv!;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i) / W + 0.5;
        uv.setXY(i, back ? 1 - u : u, uv.getY(i) / H + 0.5);
      }
      if (back) {
        // Arxa üz geriyə baxmalıdır: üçbucaqların istiqaməti və normal çevrilir.
        face.index!.array.reverse();
        const normal = face.attributes.normal!;
        for (let i = 0; i < normal.count; i++) normal.setZ(i, -1);
      }
      return face;
    };
    const body = new ExtrudeGeometry(outline, { depth: DEPTH, bevelEnabled: false, curveSegments: 16 });
    body.translate(0, 0, -DEPTH / 2);
    return { front: cover(false), back: cover(true), body };
  }, []);
}

function Ticket({ face, turn }: { face: TicketFace; turn: RefObject<Turn> }) {
  const group = useRef<Group>(null);
  const invalidate = useThree((state) => state.invalidate);
  const [maps, setMaps] = useState<{ front: CanvasTexture; back: CanvasTexture } | null>(null);
  const geometry = useTicketGeometry();
  const { title, day, holder, type, brand, qr } = face;

  useEffect(() => {
    let made: CanvasTexture[] = [];
    let gone = false;
    const item = { title, day, holder, type, brand, qr };
    void Promise.all([drawFront(item), drawBack(item)]).then((canvases) => {
      if (gone) return;
      made = canvases.map((canvas) => {
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = 8;
        return texture;
      });
      setMaps({ front: made[0]!, back: made[1]! });
      invalidate();
    });
    return () => {
      gone = true;
      made.forEach((texture) => texture.dispose());
    };
  }, [title, day, holder, type, brand, qr, invalidate]);

  useEffect(() => {
    const target = turn.current;
    target.wake = () => invalidate();
    return () => { target.wake = () => {}; };
  }, [turn, invalidate]);

  useFrame((_, delta) => {
    if (!group.current || !maps) return;
    const { rotation } = group.current;
    const { yaw, pitch } = turn.current;
    const step = Math.min(delta, 0.05);
    rotation.y = MathUtils.damp(rotation.y, yaw, 7, step);
    rotation.x = MathUtils.damp(rotation.x, pitch, 7, step);
    if (Math.abs(rotation.y - yaw) + Math.abs(rotation.x - pitch) > 0.002) invalidate();
  });

  if (!maps) return null;
  return (
    <group ref={group} rotation={[0.3, -1.15, 0]}>
      <mesh geometry={geometry.body}><meshStandardMaterial color="#d79a45" roughness={0.36} metalness={0.5} /></mesh>
      <mesh geometry={geometry.front} position-z={DEPTH / 2 + 0.002}><meshStandardMaterial map={maps.front} roughness={0.72} /></mesh>
      <mesh geometry={geometry.back} position-z={-DEPTH / 2 - 0.002}><meshStandardMaterial map={maps.back} roughness={0.72} /></mesh>
    </group>
  );
}

function Fit() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    // Dar ekranda bilet kənardan çıxmasın: kamera eninə görə uzaqlaşır.
    const half = Math.tan(MathUtils.degToRad(15));
    camera.position.z = Math.max((W * 0.56) / (half * (size.width / size.height)), (H * 0.8) / half);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, invalidate]);
  return null;
}

export default function TicketScene({ face, turn, ...controls }: SceneControls & { face: TicketFace; turn: RefObject<Turn> }) {
  return (
    <StageCanvas {...controls} still camera={{ position: [0, 0, 9], fov: 30, near: 0.5, far: 40 }}>
      <color attach="background" args={[dark.surface]} />
      <hemisphereLight args={['#fff0e4', '#a0505a', 2.2]} />
      <directionalLight position={[2, 3, 5]} color="#ffe6c4" intensity={1.7} />
      <directionalLight position={[-3, 1, -5]} color="#ffd0a0" intensity={1.7} />
      <Fit />
      <Ticket face={face} turn={turn} />
    </StageCanvas>
  );
}
