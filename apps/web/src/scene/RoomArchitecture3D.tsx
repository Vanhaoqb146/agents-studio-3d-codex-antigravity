import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, Mesh } from 'three';
import { Vector3 } from 'three';
import type { DeskLiveState } from '@agent-studio/shared';
import { VISUAL_STATE_THEMES, type StudioThemeMode } from '../theme/visualTokens.ts';

const HUB_CENTER: readonly [number, number, number] = [0, 0.02, 1.15];

function IndoorPlant3D({
  position,
  scale = 1,
}: {
  readonly position: [number, number, number];
  readonly scale?: number;
}) {
  return (
    <group position={position} scale={scale}>
      {/* Sleek Fluted Ceramic Planter */}
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.25, 0.19, 0.5, 24]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.49, 0]}>
        <cylinderGeometry args={[0.23, 0.23, 0.03, 24]} />
        <meshStandardMaterial color="#5c4033" roughness={0.9} />
      </mesh>
      {/* Multi-Stem Trunks */}
      <mesh position={[-0.03, 0.74, 0.02]} rotation={[0.08, 0, 0.1]} castShadow>
        <cylinderGeometry args={[0.028, 0.042, 0.56, 10]} />
        <meshStandardMaterial color="#785038" roughness={0.8} />
      </mesh>
      <mesh position={[0.05, 0.68, -0.02]} rotation={[-0.08, 0, -0.14]} castShadow>
        <cylinderGeometry args={[0.022, 0.034, 0.46, 10]} />
        <meshStandardMaterial color="#6b442d" roughness={0.8} />
      </mesh>
      {/* Lush Rounded Foliage Clusters */}
      <mesh position={[-0.02, 1.1, 0.02]} castShadow>
        <icosahedronGeometry args={[0.32, 1]} />
        <meshStandardMaterial color="#16a34a" roughness={0.52} />
      </mesh>
      <mesh position={[-0.2, 0.96, 0.13]} castShadow>
        <icosahedronGeometry args={[0.21, 1]} />
        <meshStandardMaterial color="#22c55e" roughness={0.48} />
      </mesh>
      <mesh position={[0.2, 0.99, -0.08]} castShadow>
        <icosahedronGeometry args={[0.23, 1]} />
        <meshStandardMaterial color="#4ade80" roughness={0.46} />
      </mesh>
      <mesh position={[0.06, 1.24, -0.05]} castShadow>
        <icosahedronGeometry args={[0.18, 1]} />
        <meshStandardMaterial color="#4ade80" roughness={0.45} />
      </mesh>
    </group>
  );
}

function CornerFloorLamp3D({
  position,
  isLight,
}: {
  readonly position: [number, number, number];
  readonly isLight: boolean;
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.22, 0.24, 0.05, 24]} />
        <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.92, 0]} castShadow>
        <cylinderGeometry args={[0.022, 0.026, 1.8, 12]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.65} roughness={0.28} />
      </mesh>
      {/* Warm Cylindrical Shade */}
      <mesh position={[0, 1.78, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.22, 0.34, 24]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#fbbf24"
          emissiveIntensity={isLight ? 0.35 : 0.95}
          roughness={0.4}
        />
      </mesh>
    </group>
  );
}

function ActiveConduitPulse({
  from,
  to,
  accentHex,
  active,
  phaseOffset,
}: {
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
  readonly accentHex: string;
  readonly active: boolean;
  readonly phaseOffset: number;
}) {
  const pulseRef = useRef<Mesh>(null);
  const startVec = useMemo(() => new Vector3(from[0], 0.04, from[2]), [from]);
  const endVec = useMemo(() => new Vector3(to[0], 0.04, to[2]), [to]);

  useFrame(({ clock }) => {
    if (!pulseRef.current || !active) {
      return;
    }
    const progress = (clock.getElapsedTime() * 0.72 + phaseOffset) % 1;
    // Ping-pong smoothly between hub and active desk
    const t = progress < 0.5 ? progress * 2 : (1 - progress) * 2;
    pulseRef.current.position.lerpVectors(startVec, endVec, t);
  });

  if (!active) {
    return null;
  }

  return (
    <mesh ref={pulseRef}>
      <sphereGeometry args={[0.085, 14, 14]} />
      <meshStandardMaterial
        color={accentHex}
        emissive={accentHex}
        emissiveIntensity={1.9}
      />
    </mesh>
  );
}

export function RoomArchitecture3D({
  desks,
  themeMode,
}: {
  readonly desks: readonly DeskLiveState[];
  readonly themeMode: StudioThemeMode;
}) {
  const outerRingRef = useRef<Mesh>(null);
  const innerRingRef = useRef<Mesh>(null);
  const holoCoreRef = useRef<Group>(null);
  const isLight = themeMode === 'daylight';

  const anyBusy = desks.some((d) => VISUAL_STATE_THEMES[d.visualState].isBusy);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    if (outerRingRef.current) {
      outerRingRef.current.rotation.z += delta * (anyBusy ? 0.65 : 0.22);
    }
    if (innerRingRef.current) {
      innerRingRef.current.rotation.z -= delta * (anyBusy ? 0.95 : 0.3);
    }
    if (holoCoreRef.current) {
      holoCoreRef.current.rotation.y += delta * (anyBusy ? 1.4 : 0.55);
      holoCoreRef.current.position.y = 0.52 + Math.sin(t * 2.1) * 0.06;
    }
  });

  const floorColor = isLight ? '#f4f6fa' : '#131c2e';
  const woodFrameColor = isLight ? '#c89d70' : '#6e4f35';
  const plinthColor = isLight ? '#334155' : '#090f1a';
  const gridMajor = isLight ? '#cbd5e1' : '#334155';
  const gridMinor = isLight ? '#e2e8f0' : '#1e293b';
  const wallColor = isLight ? '#ffffff' : '#1e293b';
  const trimColor = isLight ? '#94a3b8' : '#475569';

  return (
    <group>
      {/* Recessed Architectural Plinth for Diorama Float Depth */}
      <mesh position={[0, -0.31, 0]} receiveShadow>
        <boxGeometry args={[15.5, 0.14, 11.9]} />
        <meshStandardMaterial color={plinthColor} roughness={0.6} metalness={0.25} />
      </mesh>

      {/* Warm Nordic Oak Outer Studio Platform */}
      <mesh position={[0, -0.14, 0]} receiveShadow>
        <boxGeometry args={[16.4, 0.22, 12.8]} />
        <meshStandardMaterial color={woodFrameColor} roughness={0.5} metalness={0.05} />
      </mesh>

      {/* Bright Smooth Architectural Stone Floor */}
      <mesh position={[0, -0.02, 0]} receiveShadow>
        <boxGeometry args={[15.6, 0.05, 12.0]} />
        <meshStandardMaterial color={floorColor} roughness={0.38} metalness={0.05} />
      </mesh>

      {/* Clean Subtle Floor Grid */}
      <gridHelper args={[15.4, 22, gridMajor, gridMinor]} position={[0, 0.01, 0]} />

      {/* Central Commander Hub Medallion & Hologram Core */}
      <group position={[HUB_CENTER[0], HUB_CENTER[1], HUB_CENTER[2]]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[1.38, 48]} />
          <meshStandardMaterial
            color={isLight ? '#e2e8f0' : '#0f172a'}
            roughness={0.32}
            metalness={0.14}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
          <circleGeometry args={[1.14, 48]} />
          <meshStandardMaterial color={isLight ? '#ffffff' : '#1e293b'} roughness={0.28} />
        </mesh>
        <mesh ref={outerRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.009, 0]}>
          <ringGeometry args={[1.16, 1.27, 48]} />
          <meshStandardMaterial
            color="#0284c7"
            emissive="#0284c7"
            emissiveIntensity={anyBusy ? 0.95 : isLight ? 0.35 : 0.75}
          />
        </mesh>
        <mesh ref={innerRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.011, 0]}>
          <ringGeometry args={[0.56, 0.65, 36]} />
          <meshStandardMaterial
            color="#10b981"
            emissive="#10b981"
            emissiveIntensity={anyBusy ? 0.85 : isLight ? 0.3 : 0.65}
          />
        </mesh>

        {/* Brushed Aluminum Mini Hub Pedestal */}
        <mesh position={[0, 0.07, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.36, 0.44, 0.12, 32]} />
          <meshStandardMaterial
            color={isLight ? '#cbd5e1' : '#334155'}
            metalness={0.6}
            roughness={0.28}
          />
        </mesh>

        {/* Floating Holographic Sync Core */}
        <group ref={holoCoreRef} position={[0, 0.52, 0]}>
          <mesh>
            <octahedronGeometry args={[0.21, 0]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#0284c7"
              emissiveIntensity={anyBusy ? 1.35 : 0.75}
              metalness={0.35}
              roughness={0.15}
              transparent
              opacity={0.9}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.34, 0.016, 12, 36]} />
            <meshStandardMaterial
              color="#10b981"
              emissive="#10b981"
              emissiveIntensity={anyBusy ? 1.1 : 0.55}
            />
          </mesh>
        </group>
      </group>

      {/* Recessed Conduit Lines & Live Data Pulses from Hub to 3 Desks */}
      {desks.map((desk, idx) => {
        const dx = desk.definition.coordinates.x - HUB_CENTER[0];
        const dz = desk.definition.coordinates.z - HUB_CENTER[2];
        const length = Math.hypot(dx, dz);
        const angle = Math.atan2(dx, dz);
        const isBusy = VISUAL_STATE_THEMES[desk.visualState].isBusy;
        const conduitHex = isBusy ? VISUAL_STATE_THEMES[desk.visualState].hex : desk.definition.accentHex;
        return (
          <group key={desk.definition.id}>
            <mesh
              position={[HUB_CENTER[0] + dx / 2, 0.014, HUB_CENTER[2] + dz / 2]}
              rotation={[0, angle, 0]}
            >
              <boxGeometry args={[0.075, 0.008, Math.max(0.5, length - 1.35)]} />
              <meshStandardMaterial
                color={conduitHex}
                emissive={conduitHex}
                emissiveIntensity={isBusy ? 1.15 : isLight ? 0.22 : 0.5}
                transparent
                opacity={isBusy ? 0.92 : isLight ? 0.62 : 0.75}
              />
            </mesh>
            <ActiveConduitPulse
              from={HUB_CENTER}
              to={[
                desk.definition.coordinates.x,
                desk.definition.coordinates.y,
                desk.definition.coordinates.z,
              ]}
              accentHex={conduitHex}
              active={isBusy}
              phaseOffset={idx * 0.33}
            />
          </group>
        );
      })}

      {/* Rear Modern Glass, Acoustic Wood-Slat & Command Wall */}
      <group position={[0, 1.65, -5.85]}>
        <mesh receiveShadow castShadow>
          <boxGeometry args={[15.6, 3.3, 0.18]} />
          <meshStandardMaterial color={wallColor} roughness={0.35} />
        </mesh>

        {/* Left & Right Warm Acoustic Oak Slats */}
        {[-6.9, -6.5, -6.1, -5.7, 5.7, 6.1, 6.5, 6.9].map((slatX) => (
          <mesh key={slatX} position={[slatX, 0.05, 0.11]} castShadow>
            <boxGeometry args={[0.14, 2.7, 0.06]} />
            <meshStandardMaterial color={woodFrameColor} roughness={0.5} />
          </mesh>
        ))}

        {/* Panoramic Frosted Glass Window Band */}
        <mesh position={[0, 0.25, 0.1]}>
          <planeGeometry args={[10.4, 1.85]} />
          <meshStandardMaterial
            color={isLight ? '#dbeafe' : '#1e3a5f'}
            roughness={0.14}
            metalness={0.12}
          />
        </mesh>

        {/* Central Strategy / Kanban Display Board on Rear Wall */}
        <group position={[0, 0.26, 0.15]}>
          <mesh castShadow>
            <boxGeometry args={[4.4, 1.65, 0.08]} />
            <meshStandardMaterial color={isLight ? '#0f172a' : '#090d16'} roughness={0.22} />
          </mesh>
          {/* Top Status Accent Strip */}
          <mesh position={[0, 0.66, 0.044]}>
            <planeGeometry args={[4.1, 0.12]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#0284c7"
              emissiveIntensity={anyBusy ? 0.95 : 0.45}
            />
          </mesh>
          {/* 3 Kanban Columns with Miniature Task Cards */}
          {[
            { x: -1.35, color: '#0284c7' },
            { x: 0, color: '#10b981' },
            { x: 1.35, color: '#f59e0b' },
          ].map((col) => (
            <group key={col.x} position={[col.x, -0.08, 0.044]}>
              <mesh>
                <planeGeometry args={[1.18, 1.16]} />
                <meshStandardMaterial
                  color={col.color}
                  emissive={col.color}
                  emissiveIntensity={0.22}
                />
              </mesh>
              {[0.34, 0.04, -0.26].map((cardY, idx) => (
                <mesh key={idx} position={[0, cardY, 0.004]}>
                  <planeGeometry args={[0.96, 0.2]} />
                  <meshStandardMaterial
                    color="#f8fafc"
                    emissive={col.color}
                    emissiveIntensity={idx === 0 ? 0.4 : 0.15}
                  />
                </mesh>
              ))}
            </group>
          ))}
        </group>

        {/* Window Mullions */}
        {[-3.9, -2.55, 2.55, 3.9].map((xPos) => (
          <mesh key={xPos} position={[xPos, 0.25, 0.11]}>
            <boxGeometry args={[0.07, 1.88, 0.06]} />
            <meshStandardMaterial color={trimColor} metalness={0.4} roughness={0.4} />
          </mesh>
        ))}

        {/* Warm Oak Crown Beam + Recessed Light Bar */}
        <mesh position={[0, 1.6, 0.07]}>
          <boxGeometry args={[15.6, 0.14, 0.26]} />
          <meshStandardMaterial color={woodFrameColor} roughness={0.48} />
        </mesh>
        <mesh position={[0, 1.5, 0.14]}>
          <boxGeometry args={[10.2, 0.03, 0.05]} />
          <meshStandardMaterial
            color="#fef9c3"
            emissive="#fde68a"
            emissiveIntensity={isLight ? 0.55 : 1.15}
          />
        </mesh>
      </group>

      {/* Low Architectural Credenzas along Left & Right Edges */}
      {[-7.62, 7.62].map((sideX) => (
        <group key={sideX} position={[sideX, 0.48, -0.4]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.32, 0.96, 10.2]} />
            <meshStandardMaterial color={wallColor} roughness={0.38} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <boxGeometry args={[0.36, 0.06, 10.24]} />
            <meshStandardMaterial color={woodFrameColor} roughness={0.48} />
          </mesh>
        </group>
      ))}

      {/* Studio Corner Floor Lamps & Multi-Stem Plants */}
      <CornerFloorLamp3D position={[-6.85, 0, -4.95]} isLight={isLight} />
      <CornerFloorLamp3D position={[6.85, 0, -4.95]} isLight={isLight} />
      <IndoorPlant3D position={[-5.9, 0, -4.9]} scale={1.05} />
      <IndoorPlant3D position={[5.9, 0, -4.9]} scale={1.05} />
      <IndoorPlant3D position={[-6.65, 0, 4.75]} scale={0.92} />
      <IndoorPlant3D position={[6.65, 0, 4.75]} scale={0.92} />
    </group>
  );
}
