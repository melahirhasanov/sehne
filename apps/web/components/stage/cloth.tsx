'use client';

import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CanvasTexture, DoubleSide, type Mesh, PlaneGeometry, SRGBColorSpace } from 'three';
import { TOKENS } from '@/lib/theme';
import { drawCover, drawLines, fitText, loadFonts, loadImage, setFont } from './draw';

export type PosterText = { title: string; day: string; type: string; cover: string | null };

const WIDTH = 3.3;
const HEIGHT = 4.4;
const PIXELS = 768;
const { light, dark } = TOKENS;

async function drawPoster({ title, day, type, cover }: PosterText): Promise<HTMLCanvasElement> {
  const [image] = await Promise.all([cover ? loadImage(cover) : null, loadFonts(title + day + type)]);
  const canvas = document.createElement('canvas');
  canvas.width = PIXELS;
  canvas.height = (PIXELS * HEIGHT) / WIDTH;
  const context = canvas.getContext('2d')!;
  const [w, h, pad] = [canvas.width, canvas.height, 56];
  context.fillStyle = light.bg;
  context.fillRect(0, 0, w, h);
  let top = pad;
  if (image) {
    drawCover(context, image, 0, 0, w, h * 0.42);
    top = h * 0.42 + pad * 0.7;
  } else {
    context.fillStyle = light.accent;
    context.fillRect(0, 0, w, 26);
  }
  context.textBaseline = 'top';
  context.fillStyle = light.ink;
  setFont(context, 'body', 40, 600);
  context.fillText(type, pad, top);
  const bottom = h - pad - 56;
  context.fillStyle = light.accent;
  const box = { width: w - pad * 2, height: bottom - top - 100, from: image ? 150 : 280, to: 56, face: 'display', weight: 800, leading: 1.02 } as const;
  const { size, lines } = fitText(context, title, box);
  drawLines(context, lines, pad, top + 76, size * box.leading);
  context.fillStyle = light.ink;
  setFont(context, 'body', 52, 700);
  context.fillText(day, pad, bottom);
  return canvas;
}

/** Tədbirin afişası: yuxarıdan asılıb, aşağısı küləkdə tərpənir. */
export function Cloth({ poster, onOpen, onDrawn }: { poster: PosterText; onOpen: () => void; onDrawn: () => void }) {
  const mesh = useRef<Mesh<PlaneGeometry>>(null);
  const [texture, setTexture] = useState<CanvasTexture | null>(null);
  const geometry = useMemo(() => new PlaneGeometry(WIDTH, HEIGHT, 22, 26), []);
  const { title, day, type, cover } = poster;

  useEffect(() => {
    let made: CanvasTexture | null = null;
    let gone = false;
    void drawPoster({ title, day, type, cover }).then((canvas) => {
      if (gone) return;
      made = new CanvasTexture(canvas);
      made.colorSpace = SRGBColorSpace;
      made.anisotropy = 4;
      setTexture(made);
    });
    return () => {
      gone = true;
      made?.dispose();
    };
  }, [title, day, type, cover]);
  useEffect(() => () => { document.body.style.cursor = ''; }, []);

  useFrame(({ clock }) => {
    const shape = mesh.current?.geometry;
    if (!shape || !mesh.current?.parent?.parent?.visible) return;
    const position = shape.attributes.position!;
    const normal = shape.attributes.normal!;
    const time = clock.elapsedTime;
    const gust = 0.75 + 0.25 * Math.sin(time * 0.37);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const low = 0.5 - position.getY(i) / HEIGHT;
      const amount = low * gust;
      const a = x * 1.7 + low * 3.4 - time * 1.5;
      const b = x * 3.9 - low * 2 - time * 2.3;
      position.setZ(i, (Math.sin(a) * 0.17 + Math.sin(b) * 0.045) * amount);
      // Normal düsturdan alınır: hər kadrda bütün üzləri yenidən hesablamaqdan ucuzdur.
      const dx = (Math.cos(a) * 0.17 * 1.7 + Math.cos(b) * 0.045 * 3.9) * amount;
      const length = Math.hypot(dx, 1);
      normal.setXYZ(i, -dx / length, 0, 1 / length);
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  });

  useEffect(() => { if (texture) onDrawn(); }, [texture, onDrawn]);

  if (!texture) return null;
  const cursor = (value: string) => (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    document.body.style.cursor = value;
  };
  return (
    <group position={[0, 4.35, -3.3]}>
      <mesh position-y={HEIGHT / 2 + 0.03} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.05, 0.05, WIDTH + 0.4, 10]} /><meshStandardMaterial color="#c98a3a" roughness={0.42} metalness={0.45} /></mesh>
      {[-1, 1].map((side) => <mesh key={side} position={[side * (WIDTH / 2 - 0.1), HEIGHT / 2 + 1.5, 0]}><cylinderGeometry args={[0.012, 0.012, 3, 5]} /><meshBasicMaterial color={dark.line} /></mesh>)}
      <mesh ref={mesh} geometry={geometry} onClick={(event) => { event.stopPropagation(); onOpen(); }} onPointerOver={cursor('pointer')} onPointerOut={cursor('')}>
        <meshStandardMaterial map={texture} roughness={0.9} side={DoubleSide} emissive="#ffffff" emissiveMap={texture} emissiveIntensity={0.16} />
      </mesh>
    </group>
  );
}
