import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, Mesh } from 'three';
import type { DeskId, DeskVisualState } from '@agent-studio/shared';

interface SpecialistAvatar3DProps {
  readonly deskId: DeskId;
  readonly accentHex: string;
  readonly stateHex: string;
  readonly visualState: DeskVisualState;
}

const CHAIR_SPOKE_ANGLES = [0, 1.256, 2.513, 3.769, 5.026];

export function SpecialistAvatar3D({
  deskId,
  accentHex,
  stateHex,
  visualState,
}: SpecialistAvatar3DProps) {
  const bodyGroupRef = useRef<Group>(null);
  const headGroupRef = useRef<Group>(null);
  const leftHandRef = useRef<Mesh>(null);
  const rightHandRef = useRef<Mesh>(null);
  const haloRef = useRef<Group>(null);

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
      const leanForward = isTyping ? 0.14 : isScanning ? 0.06 : 0;
      bodyGroupRef.current.rotation.x = leanForward + Math.sin(t * 1.8) * 0.015;
      bodyGroupRef.current.position.y = 0.56 + Math.sin(t * 2.1) * 0.012;
    }

    if (headGroupRef.current) {
      if (isScanning) {
        headGroupRef.current.rotation.y = Math.sin(t * 2.2) * 0.24;
      } else if (isTyping) {
        headGroupRef.current.rotation.y = Math.sin(t * 4.2) * 0.08;
      } else {
        headGroupRef.current.rotation.y = Math.sin(t * 0.9) * 0.05;
      }
    }

    if (leftHandRef.current && rightHandRef.current) {
      if (isTyping) {
        leftHandRef.current.position.y = 0.78 + Math.abs(Math.sin(t * 15)) * 0.036;
        rightHandRef.current.position.y = 0.78 + Math.abs(Math.cos(t * 15)) * 0.036;
      } else {
        leftHandRef.current.position.y = 0.77;
        rightHandRef.current.position.y = 0.77;
      }
    }

    if (haloRef.current) {
      haloRef.current.rotation.y = t * 1.6;
      const pulse = 1 + Math.sin(t * 4.5) * 0.08;
      haloRef.current.scale.set(pulse, pulse, pulse);
    }
  });

  return (
    <group position={[0, 0, -0.64]}>
      {/* Modern Ergonomic Mesh Office Chair with 5-Star Base & Armrests */}
      <group>
        {CHAIR_SPOKE_ANGLES.map((ang) => (
          <mesh key={ang} position={[0, 0.035, -0.06]} rotation={[0, ang, 0]} castShadow>
            <boxGeometry args={[0.04, 0.03, 0.54]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.55} roughness={0.3} />
          </mesh>
        ))}
        <mesh position={[0, 0.25, -0.06]} castShadow>
          <cylinderGeometry args={[0.042, 0.052, 0.42, 16]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.55} roughness={0.28} />
        </mesh>
        <mesh position={[0, 0.48, -0.05]} castShadow>
          <boxGeometry args={[0.52, 0.085, 0.48]} />
          <meshStandardMaterial color="#334155" roughness={0.6} />
        </mesh>
        {/* Armrests */}
        {[-0.27, 0.27].map((armX) => (
          <group key={armX} position={[armX, 0.62, -0.02]}>
            <mesh position={[0, -0.08, 0]} castShadow>
              <boxGeometry args={[0.04, 0.16, 0.05]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.45} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.02, 0.04]} castShadow>
              <boxGeometry args={[0.06, 0.03, 0.26]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.9, -0.27]} rotation={[-0.08, 0, 0]} castShadow>
          <boxGeometry args={[0.48, 0.76, 0.065]} />
          <meshStandardMaterial color="#475569" roughness={0.5} />
        </mesh>
        {/* White Chair Frame Trim + Headrest */}
        <mesh position={[0, 0.9, -0.31]} rotation={[-0.08, 0, 0]}>
          <boxGeometry args={[0.51, 0.79, 0.02]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.35, -0.29]} rotation={[-0.1, 0, 0]} castShadow>
          <boxGeometry args={[0.28, 0.12, 0.05]} />
          <meshStandardMaterial color="#334155" roughness={0.55} />
        </mesh>
      </group>

      {/* Specialist Torso in Signature Jacket Color */}
      <group ref={bodyGroupRef} position={[0, 0.56, -0.03]}>
        <mesh position={[0, 0.25, 0]} castShadow>
          <capsuleGeometry args={[0.185, 0.28, 12, 20]} />
          <meshStandardMaterial color={accentHex} roughness={0.42} metalness={0.08} />
        </mesh>

        {/* Crisp White Inner Shirt Lapel */}
        <mesh position={[0, 0.34, 0.15]}>
          <boxGeometry args={[0.11, 0.18, 0.06]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>

        {/* Subtle Desk-Specific Shoulder Badge Accent */}
        <mesh position={[0.16, 0.36, 0.06]}>
          <boxGeometry args={[0.04, 0.08, 0.08]} />
          <meshStandardMaterial
            color={stateHex}
            emissive={stateHex}
            emissiveIntensity={0.65}
          />
        </mesh>

        {/* Head + Neat Hair Cap + Glowing Smart Visor */}
        <group ref={headGroupRef} position={[0, 0.61, 0.02]}>
          <mesh castShadow>
            <sphereGeometry args={[0.168, 24, 24]} />
            <meshStandardMaterial color="#fde6d2" roughness={0.45} />
          </mesh>
          {/* Modern Stylized Hair Cap */}
          <mesh position={[0, 0.05, -0.02]} rotation={[-0.2, 0, 0]} castShadow>
            <sphereGeometry args={[0.172, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            <meshStandardMaterial
              color={deskId === 'codex-qa' ? '#334155' : '#1e293b'}
              roughness={0.65}
            />
          </mesh>
          {/* Smart AR Glasses / Status Visor */}
          <mesh position={[0, 0.01, 0.138]}>
            <boxGeometry args={[0.23, 0.066, 0.06]} />
            <meshStandardMaterial
              color={stateHex}
              emissive={stateHex}
              emissiveIntensity={1.0}
              roughness={0.2}
            />
          </mesh>
          {/* Headset Mic Boom for Lead & QA */}
          {deskId !== 'codex-logic' && (
            <mesh position={[-0.17, -0.01, 0.04]} rotation={[0.4, 0, 0]}>
              <boxGeometry args={[0.02, 0.025, 0.13]} />
              <meshStandardMaterial color="#0f172a" roughness={0.35} />
            </mesh>
          )}
        </group>
      </group>

      {/* Stylized Hands over Keyboard & Mouse */}
      <mesh ref={leftHandRef} position={[-0.15, 0.77, 0.42]} castShadow>
        <sphereGeometry args={[0.048, 16, 16]} />
        <meshStandardMaterial color="#fde6d2" roughness={0.4} />
      </mesh>
      <mesh ref={rightHandRef} position={[0.16, 0.77, 0.42]} castShadow>
        <sphereGeometry args={[0.048, 16, 16]} />
        <meshStandardMaterial color="#fde6d2" roughness={0.4} />
      </mesh>

      {/* Active Floating Status Halo & Core Diamond */}
      {showBeacon && (
        <group ref={haloRef} position={[0, 1.54, -0.02]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.2, 0.26, 32]} />
            <meshStandardMaterial
              color={stateHex}
              emissive={stateHex}
              emissiveIntensity={1.3}
              transparent
              opacity={0.92}
            />
          </mesh>
          <mesh position={[0, 0.06, 0]}>
            <octahedronGeometry args={[0.07, 0]} />
            <meshStandardMaterial
              color={stateHex}
              emissive={stateHex}
              emissiveIntensity={1.4}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}
