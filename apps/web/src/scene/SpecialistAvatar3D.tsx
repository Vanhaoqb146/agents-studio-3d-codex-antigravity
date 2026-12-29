import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, Mesh } from 'three';
import type { DeskVisualState } from '@agent-studio/shared';

interface SpecialistAvatar3DProps {
  readonly accentHex: string;
  readonly stateHex: string;
  readonly visualState: DeskVisualState;
}

export function SpecialistAvatar3D({
  accentHex,
  stateHex,
  visualState,
}: SpecialistAvatar3DProps) {
  const bodyGroupRef = useRef<Group>(null);
  const headGroupRef = useRef<Group>(null);
  const leftHandRef = useRef<Mesh>(null);
  const rightHandRef = useRef<Mesh>(null);
  const haloRef = useRef<Mesh>(null);

  const isTyping = visualState === 'editing' || visualState === 'running_cmd';
  const isScanning = visualState === 'thinking' || visualState === 'reading';
  const showBeacon =
    isTyping ||
    isScanning ||
    visualState === 'interrupted' ||
    visualState === 'waiting_approval' ||
    visualState === 'error';

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();

    if (bodyGroupRef.current) {
      const leanForward = isTyping ? 0.13 : isScanning ? 0.06 : 0;
      bodyGroupRef.current.rotation.x = leanForward + Math.sin(t * 1.8) * 0.015;
      bodyGroupRef.current.position.y = 0.56 + Math.sin(t * 2.1) * 0.012;
    }

    if (headGroupRef.current) {
      if (isScanning) {
        headGroupRef.current.rotation.y = Math.sin(t * 2.2) * 0.25;
      } else if (isTyping) {
        headGroupRef.current.rotation.y = Math.sin(t * 4.2) * 0.08;
      } else {
        headGroupRef.current.rotation.y = Math.sin(t * 0.9) * 0.05;
      }
    }

    if (leftHandRef.current && rightHandRef.current) {
      if (isTyping) {
        leftHandRef.current.position.y = 0.78 + Math.abs(Math.sin(t * 15)) * 0.038;
        rightHandRef.current.position.y = 0.78 + Math.abs(Math.cos(t * 15)) * 0.038;
      } else {
        leftHandRef.current.position.y = 0.77;
        rightHandRef.current.position.y = 0.77;
      }
    }

    if (haloRef.current) {
      haloRef.current.rotation.z = t * 1.8;
      const pulse = 1 + Math.sin(t * 5) * 0.08;
      haloRef.current.scale.set(pulse, pulse, 1);
    }
  });

  return (
    <group position={[0, 0, -0.62]}>
      {/* Modern Light Ergonomic Mesh Office Chair */}
      <group>
        <mesh position={[0, 0.04, -0.06]}>
          <cylinderGeometry args={[0.28, 0.28, 0.04, 20]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.4} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.25, -0.06]} castShadow>
          <cylinderGeometry args={[0.045, 0.055, 0.42, 16]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.48, -0.05]} castShadow>
          <boxGeometry args={[0.52, 0.08, 0.48]} />
          <meshStandardMaterial color="#334155" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.88, -0.27]} rotation={[-0.08, 0, 0]} castShadow>
          <boxGeometry args={[0.48, 0.74, 0.07]} />
          <meshStandardMaterial color="#475569" roughness={0.5} />
        </mesh>
        {/* White Chair Frame Trim */}
        <mesh position={[0, 0.88, -0.31]} rotation={[-0.08, 0, 0]}>
          <boxGeometry args={[0.51, 0.77, 0.02]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
        </mesh>
      </group>

      {/* Specialist Torso in Department Signature Jacket Color */}
      <group ref={bodyGroupRef} position={[0, 0.56, -0.03]}>
        <mesh position={[0, 0.25, 0]} castShadow>
          <capsuleGeometry args={[0.18, 0.28, 12, 20]} />
          <meshStandardMaterial color={accentHex} roughness={0.42} metalness={0.08} />
        </mesh>

        {/* Crisp White Inner Shirt Lapel */}
        <mesh position={[0, 0.34, 0.15]}>
          <boxGeometry args={[0.11, 0.18, 0.06]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>

        {/* Head + Neat Hair Cap + Glowing Smart Visor */}
        <group ref={headGroupRef} position={[0, 0.6, 0.02]}>
          <mesh castShadow>
            <sphereGeometry args={[0.165, 24, 24]} />
            <meshStandardMaterial color="#fde6d2" roughness={0.45} />
          </mesh>
          {/* Modern Stylized Hair Cap */}
          <mesh position={[0, 0.05, -0.02]} rotation={[-0.2, 0, 0]} castShadow>
            <sphereGeometry args={[0.168, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            <meshStandardMaterial color="#1e293b" roughness={0.65} />
          </mesh>
          {/* Smart AR Glasses / Status Visor */}
          <mesh position={[0, 0.01, 0.135]}>
            <boxGeometry args={[0.23, 0.068, 0.06]} />
            <meshStandardMaterial
              color={stateHex}
              emissive={stateHex}
              emissiveIntensity={0.95}
              roughness={0.2}
            />
          </mesh>
        </group>
      </group>

      {/* Stylized Hands over Keyboard */}
      <mesh ref={leftHandRef} position={[-0.14, 0.77, 0.4]} castShadow>
        <sphereGeometry args={[0.048, 16, 16]} />
        <meshStandardMaterial color="#fde6d2" roughness={0.4} />
      </mesh>
      <mesh ref={rightHandRef} position={[0.14, 0.77, 0.4]} castShadow>
        <sphereGeometry args={[0.048, 16, 16]} />
        <meshStandardMaterial color="#fde6d2" roughness={0.4} />
      </mesh>

      {/* Active Status Ring Beacon */}
      {showBeacon && (
        <mesh ref={haloRef} position={[0, 1.48, -0.02]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.2, 0.26, 32]} />
          <meshStandardMaterial
            color={stateHex}
            emissive={stateHex}
            emissiveIntensity={1.2}
            transparent
            opacity={0.92}
          />
        </mesh>
      )}
    </group>
  );
}
