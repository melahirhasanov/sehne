'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { AdditiveBlending, Color, type Group, MathUtils, Object3D, ShaderMaterial } from 'three';
import { pointer } from './progress';

const SHADER = {
  vertexShader: `
    varying vec3 vNormalV; varying vec3 vView; varying float vLen;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vNormalV = normalize(normalMatrix * normal); vView = normalize(-mv.xyz); vLen = uv.y;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 uColor; uniform float uPower;
    varying vec3 vNormalV; varying vec3 vView; varying float vLen;
    void main() {
      float core = pow(abs(dot(normalize(vNormalV), normalize(vView))), 2.4);
      gl_FragColor = vec4(uColor, core * pow(vLen, 1.7) * uPower);
    }`,
};

/** Havada görünən işıq konusu. Yalnız ön üz çəkilir: arxa üz eyni pikselləri ikinci dəfə boyayırdı. */
export const beamMaterial = (color: string, power = 0.68) =>
  new ShaderMaterial({ ...SHADER, uniforms: { uColor: { value: new Color(color) }, uPower: { value: power } }, transparent: true, depthWrite: false, blending: AdditiveBlending });

export function Beam({ x, aim, color, phase }: { x: number; aim: number; color: string; phase: number }) {
  const pivot = useRef<Group>(null);
  const target = useMemo(() => new Object3D(), []);
  const material = useMemo(() => beamMaterial(color), [color]);
  useFrame(({ clock }, delta) => {
    if (!pivot.current) return;
    const goal = aim + pointer.x * 0.1 + Math.sin(clock.elapsedTime * 0.3 + phase) * 0.025;
    pivot.current.rotation.z = MathUtils.damp(pivot.current.rotation.z, goal, 2.5, delta);
    target.position.set(x + Math.sin(pivot.current.rotation.z) * 13, 1.6, 0.5);
    target.updateMatrixWorld();
  });
  return (
    <>
      <primitive object={target} />
      <spotLight position={[x, 11.5, 8]} target={target} color={color} intensity={400} angle={0.28} penumbra={0.7} decay={2} />
      <group ref={pivot} position={[x, 11.5, 8]} rotation-z={aim}>
        <group rotation-x={0.62}>
          <mesh position-y={-7} material={material}><coneGeometry args={[2.5, 14, 48, 1, true]} /></mesh>
        </group>
      </group>
    </>
  );
}
