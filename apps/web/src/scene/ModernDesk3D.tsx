import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Mesh } from 'three';
import type { DeskCoordinates3D, DeskLiveState } from '@agent-studio/shared';
import { VISUAL_STATE_THEMES, type StudioThemeMode } from '../theme/visualTokens.ts';
import { SpecialistAvatar3D } from './SpecialistAvatar3D.tsx';

interface ModernDesk3DProps {
  readonly desk: DeskLiveState;
  readonly coordinates?: DeskCoordinates3D;
  readonly themeMode: StudioThemeMode;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
}

export function ModernDesk3D({
  desk,
  coordinates,
  themeMode,
  isSelected,
  onSelect,
}: ModernDesk3DProps) {
  const [hovered, setHovered] = useState(false);
  const ringRef = useRef<Mesh>(null);
  const codePulseRef = useRef<Mesh>(null);

  const { definition, visualState } = desk;
  const coords = coordinates ?? definition.coordinates;
  const theme = VISUAL_STATE_THEMES[visualState];
  const rimHex = visualState === 'idle' ? definition.accentHex : theme.hex;
  const isLight = themeMode === 'daylight';

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ringRef.current && theme.isBusy) {
      const s = 1 + Math.sin(t * 4) * 0.025;
      ringRef.current.scale.set(s, s, 1);
    }
    if (codePulseRef.current) {
      codePulseRef.current.position.y = theme.isBusy ? 0.045 * Math.sin(t * 4.5) : 0;
    }
  });

  return (
    <group position={[coords.x, coords.y, coords.z]} rotation={[0, coords.rotationY, 0]}>
      {/* Woven Department Zone Rug + Interactive Click Area */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.016, -0.15]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = 'auto';
        }}
      >
        <circleGeometry args={[1.72, 48]} />
        <meshStandardMaterial
          color={rimHex}
          roughness={0.85}
          transparent
          opacity={isSelected ? 0.32 : hovered ? 0.22 : isLight ? 0.13 : 0.18}
        />
      </mesh>

      {/* Outer Selection / Active Status Ring */}
      {(isSelected || hovered || theme.isBusy) && (
        <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.021, -0.15]}>
          <ringGeometry args={[1.66, 1.74, 48]} />
          <meshStandardMaterial
            color={rimHex}
            emissive={rimHex}
            emissiveIntensity={theme.isBusy ? 1.15 : 0.85}
          />
        </mesh>
      )}

      {/* Brushed Aluminum Dual-Post Standing Desk Legs */}
      {[-0.86, 0.86].map((legX) => (
        <group key={legX} position={[legX, 0.36, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.075, 0.72, 0.56]} />
            <meshStandardMaterial
              color={isLight ? '#e2e8f0' : '#475569'}
              metalness={0.4}
              roughness={0.32}
            />
          </mesh>
          <mesh position={[0, -0.34, 0]} castShadow>
            <boxGeometry args={[0.13, 0.045, 0.78]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.55} roughness={0.28} />
          </mesh>
        </group>
      ))}

      {/* Under-desk Cable Modesty Tray */}
      <mesh position={[0, 0.58, 0.22]} castShadow>
        <boxGeometry args={[1.66, 0.13, 0.04]} />
        <meshStandardMaterial color={isLight ? '#cbd5e1' : '#334155'} roughness={0.45} />
      </mesh>

      {/* Natural Warm Nordic Light Oak Tabletop */}
      <mesh
        position={[0, 0.735, 0]}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <boxGeometry args={[2.04, 0.06, 0.96]} />
        <meshStandardMaterial
          color={isLight ? '#d8ad7f' : '#8b6543'}
          roughness={0.46}
          metalness={0.05}
        />
      </mesh>

      {/* 360 Status Rim LED Strip around Desk */}
      <mesh position={[0, 0.735, 0]}>
        <boxGeometry args={[2.065, 0.02, 0.985]} />
        <meshStandardMaterial
          color={rimHex}
          emissive={rimHex}
          emissiveIntensity={theme.isBusy ? 1.4 : isSelected ? 0.95 : 0.4}
        />
      </mesh>

      {/* Wood Monitor Riser Shelf with Support Feet */}
      <group position={[0, 0.81, 0.23]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.22, 0.028, 0.25]} />
          <meshStandardMaterial color={isLight ? '#c89d70' : '#6e4f35'} roughness={0.45} />
        </mesh>
        {[-0.54, 0.54].map((footX) => (
          <mesh key={footX} position={[footX, -0.028, 0]} castShadow>
            <boxGeometry args={[0.04, 0.04, 0.22]} />
            <meshStandardMaterial color="#334155" metalness={0.4} roughness={0.4} />
          </mesh>
        ))}
      </group>

      {/* Dual Sleek Studio Displays mounted firmly on a Dual VESA Monitor Arm */}
      <group position={[0, 0.824, 0.26]}>
        {/* Heavy Desk Clamp Base on Riser */}
        <mesh position={[0, 0.015, 0.06]} castShadow>
          <boxGeometry args={[0.16, 0.03, 0.14]} />
          <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.28} />
        </mesh>

        {/* Central Aluminum Vertical Pole */}
        <mesh position={[0, 0.18, 0.06]} castShadow>
          <cylinderGeometry args={[0.026, 0.03, 0.34, 16]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.22} />
        </mesh>

        {/* Articulated Horizontal Dual VESA Arms connecting Pole -> Both Monitors */}
        <mesh position={[-0.2, 0.31, 0.03]} rotation={[0, -0.14, 0]} castShadow>
          <boxGeometry args={[0.42, 0.032, 0.032]} />
          <meshStandardMaterial color="#64748b" metalness={0.65} roughness={0.28} />
        </mesh>
        <mesh position={[0.2, 0.31, 0.03]} rotation={[0, 0.14, 0]} castShadow>
          <boxGeometry args={[0.42, 0.032, 0.032]} />
          <meshStandardMaterial color="#64748b" metalness={0.65} roughness={0.28} />
        </mesh>

        {/* Left Display (Mounted solidly onto Left VESA Plate) */}
        <group position={[-0.39, 0.31, -0.025]} rotation={[0, 0.16, 0]}>
          <mesh position={[0, 0, 0.02]}>
            <boxGeometry args={[0.12, 0.12, 0.022]} />
            <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.3} />
          </mesh>
          <mesh castShadow>
            <boxGeometry args={[0.7, 0.41, 0.026]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.26} />
          </mesh>
          <mesh position={[0, 0, -0.014]}>
            <planeGeometry args={[0.68, 0.39]} />
            <meshStandardMaterial color="#0b1120" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0, -0.016]}>
            <planeGeometry args={[0.64, 0.35]} />
            <meshStandardMaterial
              color="#0f172a"
              emissive={rimHex}
              emissiveIntensity={theme.isBusy ? 0.45 : 0.2}
            />
          </mesh>
          <mesh position={[0, 0.145, -0.018]}>
            <planeGeometry args={[0.62, 0.032]} />
            <meshStandardMaterial
              color="#1e293b"
              emissive={rimHex}
              emissiveIntensity={0.35}
            />
          </mesh>
          <group position={[0, -0.02, -0.019]} ref={codePulseRef}>
            {[-0.09, -0.02, 0.05, 0.11].map((lineY, i) => (
              <mesh key={i} position={[i % 2 === 0 ? -0.07 : 0.02, lineY, 0]}>
                <planeGeometry args={[0.42 - i * 0.04, 0.024]} />
                <meshStandardMaterial
                  color="#f8fafc"
                  emissive={rimHex}
                  emissiveIntensity={theme.isBusy ? 1.15 : 0.45}
                />
              </mesh>
            ))}
          </group>
        </group>

        {/* Right Display (Mounted solidly onto Right VESA Plate) */}
        <group position={[0.39, 0.31, -0.025]} rotation={[0, -0.16, 0]}>
          <mesh position={[0, 0, 0.02]}>
            <boxGeometry args={[0.12, 0.12, 0.022]} />
            <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.3} />
          </mesh>
          <mesh castShadow>
            <boxGeometry args={[0.7, 0.41, 0.026]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.26} />
          </mesh>
          <mesh position={[0, 0, -0.014]}>
            <planeGeometry args={[0.68, 0.39]} />
            <meshStandardMaterial color="#0b1120" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0, -0.016]}>
            <planeGeometry args={[0.64, 0.35]} />
            <meshStandardMaterial
              color="#0f172a"
              emissive={definition.accentHex}
              emissiveIntensity={theme.isBusy ? 0.4 : 0.18}
            />
          </mesh>
          <mesh position={[-0.14, 0.02, -0.018]}>
            <planeGeometry args={[0.24, 0.24]} />
            <meshStandardMaterial
              color="#1e293b"
              emissive={definition.accentHex}
              emissiveIntensity={theme.isBusy ? 0.65 : 0.28}
            />
          </mesh>
          <mesh position={[0.15, 0.07, -0.018]}>
            <planeGeometry args={[0.24, 0.11]} />
            <meshStandardMaterial
              color="#f8fafc"
              emissive={definition.accentHex}
              emissiveIntensity={0.35}
            />
          </mesh>
          <mesh position={[0.15, -0.06, -0.018]}>
            <planeGeometry args={[0.24, 0.11]} />
            <meshStandardMaterial
              color="#334155"
              emissive={rimHex}
              emissiveIntensity={0.35}
            />
          </mesh>
        </group>
      </group>

      {/* Compact AI Workstation Cube on Back-Right Corner */}
      <group position={[0.82, 0.83, 0.26]}>
        <mesh castShadow>
          <boxGeometry args={[0.18, 0.13, 0.18]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.22} />
        </mesh>
        <mesh position={[0, -0.035, -0.092]}>
          <planeGeometry args={[0.11, 0.014]} />
          <meshStandardMaterial
            color={rimHex}
            emissive={rimHex}
            emissiveIntensity={theme.isBusy ? 1.5 : 0.6}
          />
        </mesh>
      </group>

      {/* Architectural Mini Desk Lamp neatly clear of Left Monitor */}
      <group position={[-0.86, 0.768, 0.1]}>
        <mesh position={[0, 0.014, 0]} castShadow>
          <cylinderGeometry args={[0.068, 0.074, 0.028, 16]} />
          <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0.01, 0.16, 0]} rotation={[0.12, 0, -0.18]} castShadow>
          <cylinderGeometry args={[0.011, 0.013, 0.3, 10]} />
          <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.28} />
        </mesh>
        <mesh position={[0.055, 0.295, -0.035]} rotation={[0.35, 0, -0.45]}>
          <cylinderGeometry args={[0.04, 0.058, 0.062, 14]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#fbbf24"
            emissiveIntensity={isLight ? 0.35 : 0.9}
          />
        </mesh>
      </group>

      {/* Desk Mat + Mechanical Keyboard + Wireless Mouse + Ceramic Coffee Mug */}
      <mesh position={[-0.02, 0.768, -0.18]}>
        <boxGeometry args={[0.84, 0.006, 0.32]} />
        <meshStandardMaterial color="#334155" roughness={0.85} />
      </mesh>
      <mesh position={[-0.08, 0.778, -0.18]}>
        <boxGeometry args={[0.42, 0.016, 0.14]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.28} />
      </mesh>
      <mesh position={[0.24, 0.778, -0.18]} castShadow>
        <capsuleGeometry args={[0.026, 0.034, 8, 12]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
      </mesh>
      <mesh position={[0.68, 0.815, -0.16]} castShadow>
        <cylinderGeometry args={[0.045, 0.039, 0.095, 18]} />
        <meshStandardMaterial color="#ffffff" roughness={0.22} />
      </mesh>

      {/* Specialist Avatar */}
      <SpecialistAvatar3D
        deskId={definition.id}
        accentHex={definition.accentHex}
        stateHex={rimHex}
        visualState={visualState}
      />
    </group>
  );
}
