import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import type { DeskId, DeskVisualState } from '@agent-studio/shared';

interface SpecialistAvatar3DProps {
  readonly deskId: DeskId;
  readonly accentHex: string;
  readonly stateHex: string;
  readonly visualState: DeskVisualState;
}

const FIVE_STAR_ANGLES = [0, 1, 2, 3, 4].map((i) => (i * Math.PI * 2) / 5);

export function SpecialistAvatar3D({
  deskId,
  accentHex,
  stateHex,
  visualState,
}: SpecialistAvatar3DProps) {
  const bodyGroupRef = useRef<Group>(null);
  const headGroupRef = useRef<Group>(null);
  const leftForearmRef = useRef<Group>(null);
  const rightForearmRef = useRef<Group>(null);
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
      const leanForward = isTyping ? 0.1 : isScanning ? 0.05 : 0.02;
      bodyGroupRef.current.rotation.x = leanForward + Math.sin(t * 1.8) * 0.012;
      bodyGroupRef.current.position.y = 0.56 + Math.sin(t * 2.0) * 0.008;
    }

    if (headGroupRef.current) {
      if (isScanning) {
        headGroupRef.current.rotation.y = Math.sin(t * 2.2) * 0.22;
      } else if (isTyping) {
        headGroupRef.current.rotation.y = Math.sin(t * 4.0) * 0.07;
      } else {
        headGroupRef.current.rotation.y = Math.sin(t * 0.9) * 0.05;
      }
    }

    if (leftForearmRef.current && rightForearmRef.current) {
      if (isTyping) {
        leftForearmRef.current.rotation.x = -0.05 + Math.sin(t * 15) * 0.09;
        rightForearmRef.current.rotation.x = -0.05 + Math.cos(t * 15) * 0.09;
      } else {
        leftForearmRef.current.rotation.x = 0;
        rightForearmRef.current.rotation.x = 0;
      }
    }

    if (haloRef.current) {
      haloRef.current.rotation.y = t * 1.6;
      const pulse = 1 + Math.sin(t * 4.5) * 0.08;
      haloRef.current.scale.set(pulse, pulse, pulse);
    }
  });

  return (
    <group position={[0, 0, -0.54]}>
      {/* Modern Ergonomic Office Chair with True 5-Star Caster Base */}
      <group position={[0, 0, -0.06]}>
        {/* Central Gas-Lift Hub Collar */}
        <mesh position={[0, 0.075, 0]} castShadow>
          <cylinderGeometry args={[0.055, 0.065, 0.06, 18]} />
          <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.28} />
        </mesh>

        {/* Exactly 5 Outward-Radiating Star Legs + 5 Caster Wheels */}
        {FIVE_STAR_ANGLES.map((ang) => (
          <group key={ang} rotation={[0, ang, 0]}>
            <mesh position={[0, 0.06, 0.145]} rotation={[0.1, 0, 0]} castShadow>
              <boxGeometry args={[0.04, 0.028, 0.27]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.58} roughness={0.28} />
            </mesh>
            <mesh position={[0, 0.036, 0.265]}>
              <cylinderGeometry args={[0.012, 0.012, 0.03, 10]} />
              <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.022, 0.265]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.022, 0.022, 0.028, 12]} />
              <meshStandardMaterial color="#1e293b" roughness={0.75} />
            </mesh>
          </group>
        ))}

        {/* Chrome Gas-Lift Piston */}
        <mesh position={[0, 0.265, 0]} castShadow>
          <cylinderGeometry args={[0.034, 0.04, 0.36, 16]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.2} />
        </mesh>

        {/* Seat Pan & Cushion */}
        <mesh position={[0, 0.465, 0.01]} castShadow receiveShadow>
          <boxGeometry args={[0.5, 0.075, 0.46]} />
          <meshStandardMaterial color="#334155" roughness={0.62} />
        </mesh>

        {/* Ergonomic T-Armrests */}
        {[-0.265, 0.265].map((armX) => (
          <group key={armX} position={[armX, 0.61, 0.04]}>
            <mesh position={[0, -0.08, -0.02]} castShadow>
              <boxGeometry args={[0.035, 0.16, 0.045]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.45} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.015, 0.03]} castShadow>
              <boxGeometry args={[0.058, 0.026, 0.24]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} />
            </mesh>
          </group>
        ))}

        {/* Contoured Mesh Backrest + Frame + Headrest */}
        <mesh position={[0, 0.87, -0.21]} rotation={[-0.08, 0, 0]} castShadow>
          <boxGeometry args={[0.46, 0.72, 0.055]} />
          <meshStandardMaterial color="#475569" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.87, -0.245]} rotation={[-0.08, 0, 0]}>
          <boxGeometry args={[0.49, 0.75, 0.02]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.31, -0.23]} rotation={[-0.1, 0, 0]} castShadow>
          <boxGeometry args={[0.26, 0.11, 0.045]} />
          <meshStandardMaterial color="#334155" roughness={0.55} />
        </mesh>
      </group>

      {/* Seated Legs / Knees under Desk */}
      {[-0.095, 0.095].map((legX) => (
        <group key={legX} position={[legX, 0.49, 0.08]}>
          <mesh position={[0, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <capsuleGeometry args={[0.062, 0.18, 8, 12]} />
            <meshStandardMaterial color="#1e293b" roughness={0.65} />
          </mesh>
          <mesh position={[0, -0.2, 0.22]} castShadow>
            <capsuleGeometry args={[0.052, 0.24, 8, 12]} />
            <meshStandardMaterial color="#1e293b" roughness={0.65} />
          </mesh>
        </group>
      ))}

      {/* Specialist Torso + Articulated Arms & Hands */}
      <group ref={bodyGroupRef} position={[0, 0.56, -0.02]}>
        <mesh position={[0, 0.25, 0]} castShadow>
          <capsuleGeometry args={[0.175, 0.26, 12, 20]} />
          <meshStandardMaterial color={accentHex} roughness={0.42} metalness={0.08} />
        </mesh>

        {/* Crisp White Inner Shirt Lapel */}
        <mesh position={[0, 0.34, 0.145]}>
          <boxGeometry args={[0.105, 0.17, 0.05]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>

        {/* Subtle Desk-Specific Shoulder Accent */}
        <mesh position={[0.15, 0.36, 0.05]}>
          <boxGeometry args={[0.038, 0.075, 0.075]} />
          <meshStandardMaterial
            color={stateHex}
            emissive={stateHex}
            emissiveIntensity={0.65}
          />
        </mesh>

        {/* LEFT ARTICULATED ARM (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand on Keyboard) */}
        <group position={[-0.195, 0.38, 0.01]}>
          <mesh castShadow>
            <sphereGeometry args={[0.062, 14, 14]} />
            <meshStandardMaterial color={accentHex} roughness={0.42} />
          </mesh>
          <mesh position={[-0.02, -0.095, 0.065]} rotation={[-0.6, 0, -0.18]} castShadow>
            <capsuleGeometry args={[0.046, 0.14, 8, 12]} />
            <meshStandardMaterial color={accentHex} roughness={0.42} />
          </mesh>
          <group ref={leftForearmRef} position={[-0.035, -0.17, 0.135]}>
            <mesh castShadow>
              <sphereGeometry args={[0.045, 12, 12]} />
              <meshStandardMaterial color={accentHex} roughness={0.42} />
            </mesh>
            <mesh position={[0.048, 0.02, 0.115]} rotation={[1.42, 0, -0.4]} castShadow>
              <capsuleGeometry args={[0.04, 0.15, 8, 12]} />
              <meshStandardMaterial color={accentHex} roughness={0.42} />
            </mesh>
            <mesh position={[0.088, 0.035, 0.2]} rotation={[1.42, 0, -0.4]}>
              <cylinderGeometry args={[0.041, 0.041, 0.022, 12]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.3} />
            </mesh>
            <mesh position={[0.105, 0.04, 0.235]} scale={[1.05, 0.68, 1.25]} castShadow>
              <sphereGeometry args={[0.042, 14, 14]} />
              <meshStandardMaterial color="#fde6d2" roughness={0.42} />
            </mesh>
          </group>
        </group>

        {/* RIGHT ARTICULATED ARM (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand on Keyboard/Mouse) */}
        <group position={[0.195, 0.38, 0.01]}>
          <mesh castShadow>
            <sphereGeometry args={[0.062, 14, 14]} />
            <meshStandardMaterial color={accentHex} roughness={0.42} />
          </mesh>
          <mesh position={[0.02, -0.095, 0.065]} rotation={[-0.6, 0, 0.18]} castShadow>
            <capsuleGeometry args={[0.046, 0.14, 8, 12]} />
            <meshStandardMaterial color={accentHex} roughness={0.42} />
          </mesh>
          <group ref={rightForearmRef} position={[0.035, -0.17, 0.135]}>
            <mesh castShadow>
              <sphereGeometry args={[0.045, 12, 12]} />
              <meshStandardMaterial color={accentHex} roughness={0.42} />
            </mesh>
            <mesh position={[-0.035, 0.02, 0.115]} rotation={[1.42, 0, 0.28]} castShadow>
              <capsuleGeometry args={[0.04, 0.15, 8, 12]} />
              <meshStandardMaterial color={accentHex} roughness={0.42} />
            </mesh>
            <mesh position={[-0.062, 0.035, 0.2]} rotation={[1.42, 0, 0.28]}>
              <cylinderGeometry args={[0.041, 0.041, 0.022, 12]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.3} />
            </mesh>
            <mesh position={[-0.075, 0.04, 0.235]} scale={[1.05, 0.68, 1.25]} castShadow>
              <sphereGeometry args={[0.042, 14, 14]} />
              <meshStandardMaterial color="#fde6d2" roughness={0.42} />
            </mesh>
          </group>
        </group>

        {/* Head + Neat Hair Cap + Glowing Smart Visor */}
        <group ref={headGroupRef} position={[0, 0.6, 0.02]}>
          <mesh castShadow>
            <sphereGeometry args={[0.165, 24, 24]} />
            <meshStandardMaterial color="#fde6d2" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.05, -0.02]} rotation={[-0.2, 0, 0]} castShadow>
            <sphereGeometry args={[0.169, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            <meshStandardMaterial
              color={deskId === 'codex-qa' ? '#334155' : '#1e293b'}
              roughness={0.65}
            />
          </mesh>
          <mesh position={[0, 0.01, 0.136]}>
            <boxGeometry args={[0.225, 0.064, 0.058]} />
            <meshStandardMaterial
              color={stateHex}
              emissive={stateHex}
              emissiveIntensity={1.0}
              roughness={0.2}
            />
          </mesh>
          {deskId !== 'codex-logic' && (
            <mesh position={[-0.165, -0.01, 0.04]} rotation={[0.4, 0, 0]}>
              <boxGeometry args={[0.02, 0.024, 0.125]} />
              <meshStandardMaterial color="#0f172a" roughness={0.35} />
            </mesh>
          )}
        </group>
      </group>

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
