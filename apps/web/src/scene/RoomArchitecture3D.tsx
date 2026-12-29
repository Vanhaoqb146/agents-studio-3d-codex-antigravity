import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Mesh } from 'three';
import { DEFAULT_DESK_DEFINITIONS } from '@agent-studio/shared';
import type { StudioThemeMode } from '../theme/visualTokens.ts';

function IndoorPlant3D({ position }: { readonly position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Minimalist Ceramic Planter Pot */}
      <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.24, 0.19, 0.48, 20]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.47, 0]}>
        <cylinderGeometry args={[0.22, 0.22, 0.03, 20]} />
        <meshStandardMaterial color="#5c4033" roughness={0.9} />
      </mesh>
      {/* Trunk */}
      <mesh position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.05, 0.55, 10]} />
        <meshStandardMaterial color="#7c5338" roughness={0.8} />
      </mesh>
      {/* Lush Layered Foliage */}
      <mesh position={[0, 1.08, 0]} castShadow>
        <dodecahedronGeometry args={[0.34, 1]} />
        <meshStandardMaterial color="#22c55e" roughness={0.55} />
      </mesh>
      <mesh position={[-0.18, 0.96, 0.12]} castShadow>
        <dodecahedronGeometry args={[0.22, 1]} />
        <meshStandardMaterial color="#16a34a" roughness={0.55} />
      </mesh>
      <mesh position={[0.19, 1.0, -0.1]} castShadow>
        <dodecahedronGeometry args={[0.24, 1]} />
        <meshStandardMaterial color="#4ade80" roughness={0.5} />
      </mesh>
    </group>
  );
}

export function RoomArchitecture3D({ themeMode }: { readonly themeMode: StudioThemeMode }) {
  const hubRingRef = useRef<Mesh>(null);
  const isLight = themeMode === 'daylight';

  useFrame((_, delta) => {
    if (hubRingRef.current) {
      hubRingRef.current.rotation.z += delta * 0.25;
    }
  });

  const floorColor = isLight ? '#f4f6fa' : '#162032';
  const woodFrameColor = isLight ? '#c89d70' : '#6e4f35';
  const gridMajor = isLight ? '#cbd5e1' : '#334155';
  const gridMinor = isLight ? '#e2e8f0' : '#1e293b';
  const wallColor = isLight ? '#ffffff' : '#1e293b';
  const trimColor = isLight ? '#94a3b8' : '#475569';

  return (
    <group>
      {/* Warm Nordic Oak Outer Studio Platform */}
      <mesh position={[0, -0.14, 0]} receiveShadow>
        <boxGeometry args={[16.2, 0.22, 12.6]} />
        <meshStandardMaterial color={woodFrameColor} roughness={0.55} metalness={0.05} />
      </mesh>

      {/* Bright Smooth Architectural Stone Floor */}
      <mesh position={[0, -0.02, 0]} receiveShadow>
        <boxGeometry args={[15.4, 0.05, 11.8]} />
        <meshStandardMaterial color={floorColor} roughness={0.4} metalness={0.05} />
      </mesh>

      {/* Clean Subtle Floor Grid */}
      <gridHelper args={[15.2, 20, gridMajor, gridMinor]} position={[0, 0.01, 0]} />

      {/* Central Commander Hub Medallion */}
      <group position={[0, 0.018, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[1.38, 48]} />
          <meshStandardMaterial
            color={isLight ? '#e2e8f0' : '#0f172a'}
            roughness={0.35}
            metalness={0.1}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
          <circleGeometry args={[1.15, 48]} />
          <meshStandardMaterial color={isLight ? '#ffffff' : '#1e293b'} roughness={0.3} />
        </mesh>
        <mesh ref={hubRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
          <ringGeometry args={[1.18, 1.29, 48]} />
          <meshStandardMaterial
            color="#0284c7"
            emissive="#0284c7"
            emissiveIntensity={isLight ? 0.35 : 0.85}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <ringGeometry args={[0.48, 0.56, 36]} />
          <meshStandardMaterial
            color="#059669"
            emissive="#059669"
            emissiveIntensity={isLight ? 0.3 : 0.7}
          />
        </mesh>
      </group>

      {/* Clean Recessed Conduit Lines from Central Hub to 4 Desks */}
      {DEFAULT_DESK_DEFINITIONS.map((desk) => {
        const dx = desk.coordinates.x;
        const dz = desk.coordinates.z;
        const length = Math.hypot(dx, dz);
        const angle = Math.atan2(dx, dz);
        return (
          <mesh
            key={desk.id}
            position={[dx / 2, 0.014, dz / 2]}
            rotation={[0, angle, 0]}
          >
            <boxGeometry args={[0.06, 0.006, Math.max(0.5, length - 1.45)]} />
            <meshStandardMaterial
              color={desk.accentHex}
              emissive={desk.accentHex}
              emissiveIntensity={isLight ? 0.2 : 0.5}
              transparent
              opacity={isLight ? 0.65 : 0.75}
            />
          </mesh>
        );
      })}

      {/* Rear Modern Glass & White Architectural Studio Wall */}
      <group position={[0, 1.55, -5.75]}>
        <mesh receiveShadow castShadow>
          <boxGeometry args={[15.4, 3.1, 0.16]} />
          <meshStandardMaterial color={wallColor} roughness={0.35} />
        </mesh>

        {/* Panoramic Frosted Glass Window Band */}
        <mesh position={[0, 0.25, 0.09]}>
          <planeGeometry args={[13.6, 1.75]} />
          <meshStandardMaterial
            color={isLight ? '#dbeafe' : '#1e3a5f'}
            roughness={0.15}
            metalness={0.1}
          />
        </mesh>

        {/* Central Strategy / Kanban Display Board on Rear Wall */}
        <group position={[0, 0.25, 0.14]}>
          <mesh castShadow>
            <boxGeometry args={[3.8, 1.45, 0.06]} />
            <meshStandardMaterial color={isLight ? '#0f172a' : '#090d16'} roughness={0.25} />
          </mesh>
          {/* Kanban Columns Visual Accent */}
          {[-1.15, 0, 1.15].map((colX, idx) => (
            <mesh key={colX} position={[colX, 0.05, 0.036]}>
              <planeGeometry args={[0.98, 1.05]} />
              <meshStandardMaterial
                color={idx === 0 ? '#0284c7' : idx === 1 ? '#6366f1' : '#10b981'}
                emissive={idx === 0 ? '#0284c7' : idx === 1 ? '#6366f1' : '#10b981'}
                emissiveIntensity={0.28}
              />
            </mesh>
          ))}
        </group>

        {/* Window Mullions */}
        {[-4.8, -2.4, 2.4, 4.8].map((xPos) => (
          <mesh key={xPos} position={[xPos, 0.25, 0.1]}>
            <boxGeometry args={[0.08, 1.8, 0.06]} />
            <meshStandardMaterial color={trimColor} metalness={0.4} roughness={0.4} />
          </mesh>
        ))}

        {/* Warm Oak Crown Beam */}
        <mesh position={[0, 1.52, 0.06]}>
          <boxGeometry args={[15.4, 0.12, 0.24]} />
          <meshStandardMaterial color={woodFrameColor} roughness={0.5} />
        </mesh>
      </group>

      {/* Side Low Architectural Credenza / Bookshelf & Studio Dividers */}
      {[-7.55, 7.55].map((sideX) => (
        <group key={sideX} position={[sideX, 0.55, -0.4]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.28, 1.1, 9.6]} />
            <meshStandardMaterial color={wallColor} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.57, 0]}>
            <boxGeometry args={[0.32, 0.06, 9.64]} />
            <meshStandardMaterial color={woodFrameColor} roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Lush Green Studio Plants in 4 Corners for Life & Spatial Depth */}
      <IndoorPlant3D position={[-6.5, 0, -4.8]} />
      <IndoorPlant3D position={[6.5, 0, -4.8]} />
      <IndoorPlant3D position={[-6.5, 0, 4.5]} />
      <IndoorPlant3D position={[6.5, 0, 4.5]} />
    </group>
  );
}
