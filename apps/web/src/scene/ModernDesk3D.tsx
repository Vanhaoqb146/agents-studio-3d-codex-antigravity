import { useState } from 'react';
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
  const { definition, visualState } = desk;
  const theme = VISUAL_STATE_THEMES[visualState];
  const rimHex = visualState === 'idle' ? definition.accentHex : theme.hex;
  const isLight = themeMode === 'daylight';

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
        <circleGeometry args={[1.68, 44]} />
        <meshStandardMaterial
          color={rimHex}
          roughness={0.85}
          transparent
          opacity={isSelected ? 0.3 : hovered ? 0.2 : isLight ? 0.13 : 0.17}
        />
      </mesh>

      {/* Outer Selection Ring */}
      {(isSelected || hovered || theme.isBusy) && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, -0.15]}>
          <ringGeometry args={[1.64, 1.71, 48]} />
          <meshStandardMaterial color={rimHex} emissive={rimHex} emissiveIntensity={0.85} />
        </mesh>
      )}

      {/* Clean White / Brushed Silver Standing Desk Frame Legs */}
      {[-0.84, 0.84].map((legX) => (
        <group key={legX} position={[legX, 0.36, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.075, 0.72, 0.68]} />
            <meshStandardMaterial
              color={isLight ? '#e2e8f0' : '#475569'}
              metalness={0.35}
              roughness={0.35}
            />
          </mesh>
          <mesh position={[0, -0.34, 0]}>
            <boxGeometry args={[0.12, 0.04, 0.78]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.5} roughness={0.3} />
          </mesh>
        </group>
      ))}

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
        <boxGeometry args={[1.95, 0.06, 0.92]} />
        <meshStandardMaterial
          color={isLight ? '#d8ad7f' : '#8b6543'}
          roughness={0.48}
          metalness={0.05}
        />
      </mesh>

      {/* 360 Status Rim LED Strip around Desk */}
      <mesh position={[0, 0.735, 0]}>
        <boxGeometry args={[1.975, 0.024, 0.945]} />
        <meshStandardMaterial
          color={rimHex}
          emissive={rimHex}
          emissiveIntensity={theme.isBusy ? 1.35 : isSelected ? 0.95 : 0.45}
        />
      </mesh>

      {/* Dual Sleek Studio Displays */}
      <group position={[0, 1.05, 0.2]}>
        <mesh position={[0, -0.17, 0.06]} castShadow>
          <cylinderGeometry args={[0.032, 0.045, 0.3, 14]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.6} roughness={0.25} />
        </mesh>

        {/* Left Display */}
        <group position={[-0.38, 0.04, -0.02]} rotation={[0, 0.18, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.68, 0.4, 0.03]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.35} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0, -0.018]}>
            <planeGeometry args={[0.63, 0.35]} />
            <meshStandardMaterial
              color="#0f172a"
              emissive={rimHex}
              emissiveIntensity={theme.isBusy ? 0.7 : 0.3}
            />
          </mesh>
        </group>

        {/* Right Display */}
        <group position={[0.38, 0.04, -0.02]} rotation={[0, -0.18, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.68, 0.4, 0.03]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.35} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0, -0.018]}>
            <planeGeometry args={[0.63, 0.35]} />
            <meshStandardMaterial
              color="#0f172a"
              emissive={definition.accentHex}
              emissiveIntensity={theme.isBusy ? 0.55 : 0.25}
            />
          </mesh>
        </group>
      </group>

      {/* Desk Accessories: Dark Desk Mat + White Keyboard + Ceramic Coffee Mug */}
      <mesh position={[0, 0.768, -0.14]}>
        <boxGeometry args={[0.74, 0.006, 0.3]} />
        <meshStandardMaterial color="#334155" roughness={0.8} />
      </mesh>
      <mesh position={[-0.05, 0.778, -0.14]}>
        <boxGeometry args={[0.42, 0.016, 0.14]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.3} />
      </mesh>
      <mesh position={[0.66, 0.81, -0.12]} castShadow>
        <cylinderGeometry args={[0.045, 0.04, 0.095, 16]} />
        <meshStandardMaterial color="#ffffff" roughness={0.25} />
      </mesh>

      {/* Specialist Avatar */}
      <SpecialistAvatar3D
        accentHex={definition.accentHex}
        stateHex={rimHex}
        visualState={visualState}
      />
    </group>
  );
}
