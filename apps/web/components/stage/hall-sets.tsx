'use client';

import type { StageKind } from '@/lib/stage-kind';

const BRASS = <meshStandardMaterial color="#c98a3a" roughness={0.42} metalness={0.45} />;
const WOOD = <meshStandardMaterial color="#5a2c1a" roughness={0.6} />;
const DARK = <meshStandardMaterial color="#2a1310" roughness={0.6} />;

function Armchair({ x, turn }: { x: number; turn: number }) {
  const cloth = <meshStandardMaterial color="#e0a03c" roughness={0.7} />;
  return (
    <group position={[x, 0.2, -1.7]} rotation-y={turn}>
      <mesh position-y={0.5}><boxGeometry args={[1.25, 0.42, 1.1]} />{cloth}</mesh>
      <mesh position={[0, 1.05, -0.45]} rotation-x={-0.12}><boxGeometry args={[1.25, 1.2, 0.26]} />{cloth}</mesh>
      {[-0.7, 0.7].map((side) => <mesh key={side} position={[side, 0.68, 0]}><boxGeometry args={[0.22, 0.62, 1.1]} />{cloth}</mesh>)}
      {[-0.5, 0.5].map((side) => <mesh key={side} position={[side, 0.13, 0.35]}><cylinderGeometry args={[0.035, 0.025, 0.28]} />{DARK}</mesh>)}
    </group>
  );
}

function MicStand({ x, z, height = 1.9 }: { x: number; z: number; height?: number }) {
  return (
    <group position={[x, 0.2, z]}>
      <mesh position-y={0.03}><cylinderGeometry args={[0.32, 0.36, 0.06, 24]} />{DARK}</mesh>
      <mesh position-y={height / 2}><cylinderGeometry args={[0.025, 0.025, height, 8]} />{BRASS}</mesh>
      <mesh position={[0, height + 0.08, 0.05]} rotation-x={0.5}><capsuleGeometry args={[0.09, 0.16, 6, 14]} />{BRASS}</mesh>
    </group>
  );
}

function Signing() {
  return (
    <group position={[0, 0.2, -1.2]}>
      <mesh position-y={1.05}><boxGeometry args={[3.6, 0.12, 1.3]} />{WOOD}</mesh>
      {/* Masa örtüyü zala tərəf düşür. */}
      <mesh position={[0, 0.56, 0.62]}><boxGeometry args={[3.5, 0.96, 0.05]} /><meshStandardMaterial color="#8f1a2e" roughness={0.9} /></mesh>
      {[-1.25, -0.72].map((x, stack) => Array.from({ length: 4 - stack }, (_, index) => (
        <mesh key={`${stack}${index}`} position={[x, 1.18 + index * 0.13, -0.1]} rotation-y={(index % 2 ? 0.12 : -0.08) + stack * 0.1}><boxGeometry args={[0.46, 0.12, 0.62]} /><meshStandardMaterial color={['#e0a03c', '#f2d9c4', '#c5432f', '#f2d9c4'][index]!} roughness={0.8} /></mesh>
      )))}
      <group position={[0.55, 1.13, 0.05]} rotation-x={0.12}>
        {[-1, 1].map((side) => <mesh key={side} position-x={side * 0.24} rotation-z={side * 0.1}><boxGeometry args={[0.48, 0.05, 0.64]} /><meshStandardMaterial color="#fff3e6" roughness={0.9} /></mesh>)}
      </group>
      <group position={[0.3, 0, -1.05]}>
        <mesh position-y={1.2}><boxGeometry args={[1, 1.5, 0.16]} /><meshStandardMaterial color="#e0a03c" roughness={0.7} /></mesh>
      </group>
    </group>
  );
}

function Lecture() {
  return (
    <group position={[-1.9, 0.2, -1.2]} rotation-y={0.3}>
      <mesh position-y={0.62}><boxGeometry args={[1.05, 1.24, 0.6]} />{WOOD}</mesh>
      <mesh position={[0, 1.32, 0.02]} rotation-x={0.3}><boxGeometry args={[1.3, 0.08, 0.86]} />{WOOD}</mesh>
      <mesh position={[0, 0.66, 0.31]}><boxGeometry args={[0.6, 0.6, 0.03]} />{BRASS}</mesh>
      <mesh position={[0.32, 1.6, 0]} rotation-x={0.35}><cylinderGeometry args={[0.014, 0.014, 0.5, 6]} />{BRASS}</mesh>
      <mesh position={[0.32, 1.86, 0.09]}><sphereGeometry args={[0.065, 14, 10]} />{DARK}</mesh>
    </group>
  );
}

function Concert() {
  return (
    <>
      <MicStand x={-2.1} z={-0.7} />
      <MicStand x={2.1} z={-0.7} height={1.6} />
      <mesh position={[2.1, 0.65, -1.6]}><cylinderGeometry args={[0.42, 0.42, 0.1, 24]} />{WOOD}</mesh>
      {[0, 1, 2].map((leg) => <mesh key={leg} position={[2.1 + Math.sin(leg * 2.09) * 0.28, 0.4, -1.6 + Math.cos(leg * 2.09) * 0.28]}><cylinderGeometry args={[0.025, 0.025, 0.5, 6]} />{DARK}</mesh>)}
      {/* Səhnə monitorları */}
      {[-3.9, 3.9].map((x) => <mesh key={x} position={[x, 0.55, 0.2]} rotation={[-0.5, x > 0 ? -0.4 : 0.4, 0]}><boxGeometry args={[1.1, 0.7, 0.6]} />{DARK}</mesh>)}
      {[-3, -1, 1, 3].map((x) => (
        <group key={x} position={[x * 1.35, 6.75, -2.4]}>
          <mesh rotation-x={-0.7}><cylinderGeometry args={[0.2, 0.28, 0.5, 18]} />{DARK}</mesh>
          <mesh position={[0, -0.21, 0.17]} rotation-x={-0.7}><cylinderGeometry args={[0.24, 0.24, 0.02, 18]} /><meshBasicMaterial color="#ffc677" /></mesh>
        </group>
      ))}
    </>
  );
}

export function StageSet({ kind }: { kind: StageKind }) {
  if (kind === 'signing') return <Signing />;
  if (kind === 'lecture') return <Lecture />;
  if (kind === 'concert') return <Concert />;
  return <><Armchair x={-1.6} turn={0.42} /><Armchair x={1.6} turn={-0.42} /></>;
}
