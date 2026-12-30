import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Mesh } from 'three';
import type { DeskLiveState } from '@agent-studio/shared';
import { VISUAL_STATE_THEMES, type StudioThemeMode } from '../theme/visualTokens.ts';
import { SpecialistAvatar3D } from './SpecialistAvatar3D.tsx';

interface ModernDesk3DProps {
  readonly desk: DeskLiveState;
  readonly themeMode: StudioThemeMode;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
}

export function ModernDesk3D({
  desk,
  themeMode,
  isSelected,
  onSelect,
}: ModernDesk3DProps) {
  const [hovered, setHovered] = useState(false);
  const ringRef = useRef<Mesh>(null);
  const codePulseRef = useRef<Mesh>(null);

  const { definition, visualState } = desk;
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
      codePulseRef.current.position.y = theme.isBusy ? 0.06 * Math.sin(t * 4.5) : 0;
    }
  });

  return (
    <group
      position={[
        definition.coordinates.x,
        definition.coordinates.y,
        definition.coordinates.z,
      ]}
      rotation={[0, definition.coordinates.rotationY, 0]}
    >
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

      {/* Brushed Aluminum Dual-Post Standing Desk Legs + Crossbar */}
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
      {/* Cable Modesty Tray */}
      <mesh position={[0, 0.58, 0.18]} castShadow>
        <boxGeometry args={[1.66, 0.14, 0.04]} />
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
        <boxGeometry args={[2.02, 0.06, 0.96]} />
        <meshStandardMaterial
          color={isLight ? '#d8ad7f' : '#8b6543'}
          roughness={0.46}
          metalness={0.05}
        />
      </mesh>

      {/* 360 Status Rim LED Strip around Desk */}
      <mesh position={[0, 0.735, 0]}>
        <boxGeometry args={[2.045, 0.022, 0.985]} />
        <meshStandardMaterial
          color={rimHex}
          emissive={rimHex}
          emissiveIntensity={theme.isBusy ? 1.4 : isSelected ? 0.95 : 0.4}
        />
      </mesh>

      {/* Wood Monitor Riser Shelf */}
      <mesh position={[0, 0.805, 0.22]} castShadow receiveShadow>
        <boxGeometry args={[1.25, 0.03, 0.24]} />
        <meshStandardMaterial color={isLight ? '#c89d70' : '#6e4f35'} roughness={0.45} />
      </mesh>

      {/* Dual Sleek Studio Displays with Simulated Code/UI Bars */}
      <group position={[0, 1.09, 0.22]}>
        {/* Aluminum Dual Arm Stem */}
        <mesh position={[0, -0.2, 0.06]} castShadow>
          <cylinderGeometry args={[0.032, 0.044, 0.34, 16]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.22} />
        </mesh>

        {/* Left Display */}
        <group position={[-0.4, 0.05, -0.02]} rotation={[0, 0.16, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.72, 0.42, 0.03]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.4} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0, -0.017]}>
            <planeGeometry args={[0.67, 0.37]} />
            <meshStandardMaterial
              color="#0f172a"
              emissive={rimHex}
              emissiveIntensity={theme.isBusy ? 0.52 : 0.22}
            />
          </mesh>
          {/* Glowing UI/Code Lines on Left Monitor (facing avatar) */}
          <group position={[0, 0, -0.02]} ref={codePulseRef}>
            {[-0.1, -0.02, 0.06, 0.12].map((lineY, i) => (
              <mesh key={i} position={[i % 2 === 0 ? -0.06 : 0.03, lineY, 0]}>
                <planeGeometry args={[0.42 - i * 0.04, 0.028]} />
                <meshStandardMaterial
                  color="#f8fafc"
                  emissive={rimHex}
                  emissiveIntensity={theme.isBusy ? 1.2 : 0.45}
                />
              </mesh>
            ))}
          </group>
        </group>

        {/* Right Display */}
        <group position={[0.4, 0.05, -0.02]} rotation={[0, -0.16, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.72, 0.42, 0.03]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.4} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0, -0.017]}>
            <planeGeometry args={[0.67, 0.37]} />
            <meshStandardMaterial
              color="#0f172a"
              emissive={definition.accentHex}
              emissiveIntensity={theme.isBusy ? 0.45 : 0.2}
            />
          </mesh>
        </group>
      </group>

      {/* Compact AI Workstation Cube on Right Corner */}
      <group position={[0.8, 0.835, 0.22]}>
        <mesh castShadow>
          <boxGeometry args={[0.19, 0.14, 0.19]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.22} />
        </mesh>
        <mesh position={[0, -0.04, -0.097]}>
          <planeGeometry args={[0.12, 0.015]} />
          <meshStandardMaterial
            color={rimHex}
            emissive={rimHex}
            emissiveIntensity={theme.isBusy ? 1.5 : 0.6}
          />
        </mesh>
      </group>

      {/* Architectural Mini Desk Lamp on Left Corner */}
      <group position={[-0.82, 0.77, 0.22]}>
        <mesh position={[0, 0.015, 0]} castShadow>
          <cylinderGeometry args={[0.075, 0.08, 0.03, 16]} />
          <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.18, 0]} rotation={[0.18, 0, -0.2]} castShadow>
          <cylinderGeometry args={[0.012, 0.014, 0.34, 10]} />
          <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.28} />
        </mesh>
        <mesh position={[0.06, 0.33, -0.05]} rotation={[0.3, 0, -0.4]}>
          <cylinderGeometry args={[0.045, 0.065, 0.07, 14]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#fbbf24"
            emissiveIntensity={isLight ? 0.35 : 0.9}
          />
        </mesh>
      </group>

      {/* Desk Mat + Mechanical Keyboard + Wireless Mouse + Ceramic Coffee Mug */}
      <mesh position={[-0.02, 0.768, -0.16]}>
        <boxGeometry args={[0.84, 0.006, 0.34]} />
        <meshStandardMaterial color="#334155" roughness={0.85} />
      </mesh>
      <mesh position={[-0.1, 0.778, -0.16]}>
        <boxGeometry args={[0.42, 0.016, 0.14]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.28} />
      </mesh>
      <mesh position={[0.24, 0.778, -0.16]} castShadow>
        <capsuleGeometry args={[0.028, 0.036, 8, 12]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
      </mesh>
      <mesh position={[0.68, 0.815, -0.14]} castShadow>
        <cylinderGeometry args={[0.046, 0.04, 0.1, 18]} />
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
