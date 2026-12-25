'use client';

import { useFrame } from '@react-three/fiber';
import { type ReactNode, type RefObject, useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  type Group,
  type InstancedMesh,
  MathUtils,
  Object3D,
  PlaneGeometry,
  type Points,
} from 'three';
import type { StageKind } from '@/lib/stage-kind';
import { Beam } from './beam';
import { Cloth, type PosterText } from './cloth';
import { StageSet } from './hall-sets';
import { pointer, type Progress } from './progress';
import type { SceneControls } from './stage';
import { StageCanvas } from './stage-canvas';

const HALF = 7.2;
const HEIGHT = 7.6;
const ROWS = 11;
const PER_ROW = 34;

function useCurtainGeometry() {
  return useMemo(() => {
    const geometry = new PlaneGeometry(HALF, HEIGHT, 180, 8);
    const position = geometry.attributes.position!;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const low = 0.5 - y / HEIGHT;
      // İki fərqli tezlik: bütün büküşlər eyni olanda parça plastik kimi görünür.
      const fold = Math.sin(x * 7.3 + Math.sin(x * 1.7) * 1.3) * 0.2 + Math.sin(x * 15.1 + y * 0.12) * 0.05;
      position.setZ(i, fold * (0.55 + low * 0.6));
    }
    geometry.translate(HALF / 2, 0, 0);
    geometry.computeVertexNormals();
    return geometry;
  }, []);
}

function Curtain({ progress }: { progress: Progress }) {
  const left = useRef<Group>(null);
  const right = useRef<Group>(null);
  const geometry = useCurtainGeometry();
  useFrame(({ clock }, delta) => {
    const open = MathUtils.smoothstep(progress.current, 0.12, 0.8);
    const sway = Math.sin(clock.elapsedTime * 0.5) * 0.004;
    const scale = 1.1 - open * 0.72 + sway;
    if (left.current) left.current.scale.x = MathUtils.damp(left.current.scale.x, scale, 6, delta);
    if (right.current) right.current.scale.x = MathUtils.damp(right.current.scale.x, -scale, 6, delta);
  });
  const material = <meshPhysicalMaterial color="#87142f" roughness={0.92} sheen={0.65} sheenColor="#da6775" side={DoubleSide} />;
  return (
    <group position={[0, HEIGHT / 2, 0.4]}>
      <group ref={left} position-x={-HALF - 0.7}><mesh geometry={geometry}>{material}</mesh></group>
      <group ref={right} position-x={HALF + 0.7} scale-x={-1}><mesh geometry={geometry}>{material}</mesh></group>
      <group position={[-HALF, HEIGHT / 2 - 0.3, 0.55]} scale={[2, 0.16, 1]}><mesh geometry={geometry}>{material}</mesh></group>
    </group>
  );
}

function Seats() {
  const backs = useRef<InstancedMesh>(null);
  const cushions = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const dummy = new Object3D();
    const tint = new Color();
    let i = 0;
    for (let row = 0; row < ROWS; row++) {
      const radius = 13 + row * 1.12;
      for (let n = 0; n < PER_ROW; n++) {
        const side = n < PER_ROW / 2 ? -1 : 1;
        const angle = ((n - (PER_ROW - 1) / 2) * 0.78 + side * 0.55) / radius;
        dummy.position.set(Math.sin(angle) * radius, row * 0.24 + 0.55, Math.cos(angle) * radius - 7.4);
        dummy.rotation.set(0.12, angle, 0);
        dummy.updateMatrix();
        backs.current?.setMatrixAt(i, dummy.matrix);
        // Bir az fərqli ton: köhnə məxmər heç vaxt bərabər rəngdə olmur.
        backs.current?.setColorAt(i, tint.set('#b01e38').multiplyScalar(0.8 + ((n * 37 + row * 17) % 10) / 25));
        dummy.position.y -= 0.24;
        dummy.position.z -= 0.24;
        dummy.rotation.x = 0;
        dummy.updateMatrix();
        cushions.current?.setMatrixAt(i, dummy.matrix);
        i++;
      }
    }
    for (const mesh of [backs.current, cushions.current]) if (mesh) mesh.instanceMatrix.needsUpdate = true;
    if (backs.current?.instanceColor) backs.current.instanceColor.needsUpdate = true;
  }, []);
  const count = ROWS * PER_ROW;
  return (
    <>
      <instancedMesh ref={backs} args={[undefined, undefined, count]} frustumCulled={false}>
        <capsuleGeometry args={[0.3, 0.42, 4, 10]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={cushions} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[0.6, 0.12, 0.5]} />
        <meshLambertMaterial color="#6b1424" />
      </instancedMesh>
    </>
  );
}

function Dust() {
  const points = useRef<Points>(null);
  const geometry = useMemo(() => {
    const data = new Float32Array(260 * 3);
    // Sabit toxum: hər yüklənmədə eyni kadr alınır.
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 260; i++) data.set([(random() - 0.5) * 14, random() * 8 + 1, random() * 9 + 1], i * 3);
    return new BufferGeometry().setAttribute('position', new BufferAttribute(data, 3));
  }, []);
  useFrame(({ clock }) => {
    if (points.current) points.current.position.set(Math.sin(clock.elapsedTime * 0.07) * 0.6, Math.sin(clock.elapsedTime * 0.11) * 0.4, 0);
  });
  return <points ref={points} geometry={geometry}><pointsMaterial color="#ffd9a3" size={0.028} transparent opacity={0.55} depthWrite={false} /></points>;
}

function House() {
  const wall = <meshLambertMaterial color="#6b1626" />;
  const trim = <meshStandardMaterial color="#c98a3a" roughness={0.42} metalness={0.45} />;
  return (
    <>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 12.6, 6, 0.9]}><boxGeometry args={[10, 14, 1]} />{wall}</mesh>
          <mesh position={[side * 7.45, 3.9, 1.1]}><boxGeometry args={[0.34, 8.2, 0.9]} />{trim}</mesh>
          {[2.2, 5.4].map((y) => (
            <group key={y} position={[side * 12.4, y, 5]} rotation-y={side * -0.55}>
              <mesh><boxGeometry args={[4.6, 1.1, 1.4]} />{wall}</mesh>
              <mesh position-y={0.6}><boxGeometry args={[4.75, 0.14, 1.55]} />{trim}</mesh>
              <mesh position={[0, 0.72, -0.1]}><boxGeometry args={[4.4, 0.06, 1.2]} /><meshBasicMaterial color="#ffb765" /></mesh>
            </group>
          ))}
        </group>
      ))}
      <mesh position={[0, 10.6, 0.9]}><boxGeometry args={[24, 5.4, 1]} />{wall}</mesh>
      <mesh position={[0, 7.95, 1.1]}><boxGeometry args={[15.2, 0.34, 0.9]} />{trim}</mesh>
      <mesh position={[0, -0.25, -1]}><boxGeometry args={[14.6, 0.9, 6.4]} /><meshStandardMaterial roughness={0.54} color="#78492d" /></mesh>
      <mesh position={[0, 4, -4.2]}><planeGeometry args={[17, 9]} /><meshLambertMaterial color="#652439" emissive="#260d18" /></mesh>
      <mesh position={[0, 3.1, 21]} rotation-x={-Math.PI / 2 - 0.21}><planeGeometry args={[44, 32]} /><meshLambertMaterial color="#5a1420" /></mesh>
      <mesh position={[0, -0.12, 3.8]} rotation-x={-Math.PI / 2}><planeGeometry args={[44, 5]} /><meshLambertMaterial color="#5a1420" /></mesh>
      <pointLight position={[0, 5.6, -1.6]} color="#ffc98a" intensity={26} distance={12} />
    </>
  );
}

/** Pərdə bağlı olanda arxasındakılar çəkilmir. warm: ilk kadrlarda çəkilir ki, pərdə açılanda videokart onları hazırlamaq üçün donmasın. */
function Behind({ progress, warm, children }: { progress: Progress; warm: RefObject<number>; children: ReactNode }) {
  const group = useRef<Group>(null);
  useFrame(() => {
    if (group.current) group.current.visible = warm.current-- > 0 || progress.current > 0.1;
  });
  return <group ref={group}>{children}</group>;
}

function CameraMove({ progress }: { progress: Progress }) {
  useFrame(({ camera, size }, delta) => {
    const p = MathUtils.smootherstep(progress.current, 0, 1);
    const portrait = MathUtils.clamp(1.25 - size.width / size.height, 0, 0.8);
    camera.position.x = MathUtils.damp(camera.position.x, pointer.x * 0.5, 3, delta);
    camera.position.y = MathUtils.damp(camera.position.y, MathUtils.lerp(4.9, 3.5, p) + pointer.y * 0.15, 5, delta);
    camera.position.z = MathUtils.damp(camera.position.z, MathUtils.lerp(16, 10.8, p) + portrait * 2, 5, delta);
    camera.lookAt(0, MathUtils.lerp(3.7, 2.5, p), 0);
  });
  return null;
}

type Props = SceneControls & { daylight?: boolean; progress: Progress; kind: StageKind; /** Növbəti tədbir yoxdursa, afişa asılmır. */ poster?: PosterText; onOpen?: () => void };

export default function HallScene({ daylight, progress, kind, poster, onOpen, ...controls }: Props) {
  const warm = useRef(4);
  const rewarm = useCallback(() => { warm.current = 4; }, []);
  return (
    <StageCanvas {...controls} camera={{ fov: 42, position: [0, 4.9, 16], near: 0.5, far: 60 }}>
      <color attach="background" args={['#1d040a']} />
      <fog attach="fog" args={['#1d040a', 18, 38]} />
      <hemisphereLight args={daylight ? ['#fff3db', '#af7864', 2.65] : ['#ffd8bb', '#5d1627', 1.8]} />
      <House />
      <Behind progress={progress} warm={warm}>
        <StageSet kind={kind} />
        {poster && onOpen && <Cloth poster={poster} onOpen={onOpen} onDrawn={rewarm} />}
      </Behind>
      <Curtain progress={progress} />
      <Seats />
      <Beam x={-6} aim={0.3} color="#ffd9a0" phase={0} />
      <Beam x={6} aim={-0.3} color="#ffd9a0" phase={2} />
      <Beam x={0} aim={0} color="#ffb59a" phase={4} />
      <Dust />
      <CameraMove progress={progress} />
    </StageCanvas>
  );
}
