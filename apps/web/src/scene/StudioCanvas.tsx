import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Lock, OctagonX, Plus } from 'lucide-react';
import { Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { DeskId, DeskLiveState } from '@agent-studio/shared';
import { usePageVisibility } from '../hooks/usePageVisibility.ts';
import { useStudioStore } from '../state/studioStore.ts';
import { VISUAL_STATE_THEMES, getPillClass } from '../theme/visualTokens.ts';
import { ModernDesk3D } from './ModernDesk3D.tsx';
import { RoomArchitecture3D } from './RoomArchitecture3D.tsx';

function CameraRig({
  selectedDesk,
  resetTick,
}: {
  readonly selectedDesk: DeskLiveState | null;
  readonly resetTick: number;
}) {
  const { camera, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const desiredTarget = useRef(new Vector3(0, 0.55, 0));
  const desiredCamPos = useRef(new Vector3(0, 8.8, 11.8));
  const autoFraming = useRef(true);

  const widthBucket = Math.round(size.width / 80);

  useEffect(() => {
    const aspect = Math.max(0.45, size.width / Math.max(1, size.height));
    // Ensure the full 16.2-unit-wide 3D room (all 3 desks) fits cleanly even in a compact left rail
    const dist = Math.min(25.5, Math.max(14.5, 9.2 / (aspect * 0.364)));
    const targetX = selectedDesk ? selectedDesk.definition.coordinates.x * 0.08 : 0;
    const targetZ = selectedDesk ? selectedDesk.definition.coordinates.z * 0.08 : 0;

    desiredTarget.current.set(targetX, 0.55, targetZ);
    desiredCamPos.current.set(targetX, 0.55 + dist * 0.598, targetZ + dist * 0.802);
    autoFraming.current = true;
  }, [selectedDesk, resetTick, widthBucket, size.width, size.height]);

  useFrame((_, delta) => {
    if (!controlsRef.current) {
      return;
    }
    if (autoFraming.current) {
      const step = Math.min(1, delta * 5.2);
      camera.position.lerp(desiredCamPos.current, step);
      controlsRef.current.target.lerp(desiredTarget.current, step);
      if (
        camera.position.distanceTo(desiredCamPos.current) < 0.05 &&
        controlsRef.current.target.distanceTo(desiredTarget.current) < 0.03
      ) {
        autoFraming.current = false;
      }
    }
    controlsRef.current.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={5}
      maxDistance={26}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI / 2 - 0.1}
      onStart={() => {
        autoFraming.current = false;
      }}
    />
  );
}

function DeskAnchorProjector({
  desks,
  cardRefs,
}: {
  readonly desks: readonly DeskLiveState[];
  readonly cardRefs: React.RefObject<Record<string, HTMLDivElement | null>>;
}) {
  const { camera, size } = useThree();
  const scratch = useRef(new Vector3());

  useFrame(() => {
    const map = cardRefs.current;
    if (!map) {
      return;
    }
    for (const desk of desks) {
      const el = map[desk.definition.id];
      if (!el) {
        continue;
      }
      const { x, y, z, rotationY } = desk.definition.coordinates;
      const worldX = x - Math.sin(rotationY) * 0.25;
      const worldZ = z - Math.cos(rotationY) * 0.25;
      scratch.current.set(worldX, y + 2.32, worldZ).project(camera);

      if (scratch.current.z > 1) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const screenX = (scratch.current.x * 0.5 + 0.5) * size.width;
      const screenY = (-scratch.current.y * 0.5 + 0.5) * size.height;
      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
      el.style.transform = `translate3d(${screenX.toFixed(1)}px, ${screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  });

  return null;
}

function GpuSaverSpatialBoard() {
  const desks = useStudioStore((s) => s.desks);
  const themeMode = useStudioStore((s) => s.themeMode);
  const selectedDeskId = useStudioStore((s) => s.selectedDeskId);
  const selectDesk = useStudioStore((s) => s.selectDesk);
  const openAssignModal = useStudioStore((s) => s.openAssignModal);
  const interruptTask = useStudioStore((s) => s.interruptTask);
  const isLight = themeMode === 'daylight';

  return (
    <div
      className={`flex h-full w-full items-center justify-center p-6 pb-24 ${
        isLight ? 'bg-slate-100 text-slate-900' : 'bg-slate-950 text-slate-100'
      }`}
    >
      <div className="grid w-full max-w-5xl grid-cols-1 gap-5 md:grid-cols-3">
        {desks.map((desk) => {
          const theme = VISUAL_STATE_THEMES[desk.visualState];
          const selected = selectedDeskId === desk.definition.id;
          return (
            <div
              key={desk.definition.id}
              onClick={() => selectDesk(desk.definition.id)}
              className={`rounded-2xl border p-5 shadow-sm transition cursor-pointer ${
                isLight
                  ? selected
                    ? 'border-sky-500 bg-white ring-2 ring-sky-500/20'
                    : 'border-slate-200 bg-white hover:border-sky-400'
                  : selected
                    ? 'border-sky-400 bg-slate-900/95 ring-2 ring-sky-500/20'
                    : 'border-slate-800 bg-slate-900/75 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className="rounded px-2 py-0.5 text-xs font-bold"
                  style={{
                    backgroundColor: `${desk.definition.accentHex}1f`,
                    color: desk.definition.accentHex,
                  }}
                >
                  {desk.definition.badgeLabel}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${getPillClass(theme, themeMode)}`}
                >
                  {theme.label}
                </span>
              </div>
              <h3 className="mt-3 text-base font-bold">{desk.definition.title}</h3>
              <p className="mt-1 text-[11px] font-mono text-sky-600">
                {desk.modelConfig.model ?? 'Mặc định'} · {desk.modelConfig.effort}
              </p>
              <p
                className={`mt-1 text-xs line-clamp-2 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}
              >
                {desk.detail}
              </p>
              <div className="mt-4 flex justify-end gap-2">
                {theme.isBusy && desk.activeTaskId ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void interruptTask(desk.activeTaskId!);
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    NGẮT NGAY
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openAssignModal(desk.definition.id);
                    }}
                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
                  >
                    + Giao việc
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StudioCanvas() {
  const isPageVisible = usePageVisibility();
  const gpuSaverMode = useStudioStore((s) => s.gpuSaverMode);
  const themeMode = useStudioStore((s) => s.themeMode);
  const desks = useStudioStore((s) => s.desks);
  const selectedDeskId = useStudioStore((s) => s.selectedDeskId);
  const cameraResetTick = useStudioStore((s) => s.cameraResetTick);
  const selectDesk = useStudioStore((s) => s.selectDesk);
  const openAssignModal = useStudioStore((s) => s.openAssignModal);
  const interruptTask = useStudioStore((s) => s.interruptTask);

  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  if (gpuSaverMode) {
    return <GpuSaverSpatialBoard />;
  }

  const isLight = themeMode === 'daylight';
  const bgHex = isLight ? '#e6edf5' : '#0b1220';
  const selectedDesk = desks.find((d) => d.definition.id === selectedDeskId) ?? null;

  return (
    <div className="relative h-full w-full">
      <Canvas
        shadows
        dpr={[1, 1.5]}
        frameloop={isPageVisible ? 'always' : 'never'}
        camera={{ position: [0, 8.8, 11.8], fov: 40 }}
        onPointerMissed={() => selectDesk(null)}
      >
        <color attach="background" args={[bgHex]} />
        <fog attach="fog" args={[bgHex, 24, 44]} />

        <hemisphereLight
          args={[
            isLight ? '#ffffff' : '#94a3b8',
            isLight ? '#cbd5e1' : '#1e293b',
            isLight ? 1.2 : 0.7,
          ]}
        />
        <ambientLight intensity={isLight ? 0.55 : 0.45} />
        <directionalLight
          position={[8, 14, 9]}
          intensity={isLight ? 1.45 : 1.15}
          color="#fffdf8"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-left={-10}
          shadow-camera-right={10}
          shadow-camera-top={10}
          shadow-camera-bottom={-10}
        />
        <directionalLight
          position={[-8, 9, -6]}
          intensity={isLight ? 0.55 : 0.35}
          color="#e0f2fe"
        />

        <RoomArchitecture3D themeMode={themeMode} />

        {desks.map((desk) => (
          <ModernDesk3D
            key={desk.definition.id}
            desk={desk}
            themeMode={themeMode}
            isSelected={selectedDeskId === desk.definition.id}
            onSelect={() => selectDesk(desk.definition.id)}
          />
        ))}

        <DeskAnchorProjector desks={desks} cardRefs={cardRefs} />
        <CameraRig selectedDesk={selectedDesk} resetTick={cameraResetTick} />
      </Canvas>

      {/* Pure React 19 Projected 3D Desk Nameplates scoped strictly inside the 3D Stage */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {desks.map((desk) => {
          const { definition, visualState, modelConfig, lockedPaths } = desk;
          const theme = VISUAL_STATE_THEMES[visualState];
          const isSelected = selectedDeskId === (definition.id as DeskId);
          const cardWidthClass = selectedDeskId ? 'w-48' : 'w-64';

          return (
            <div
              key={definition.id}
              ref={(el) => {
                cardRefs.current[definition.id] = el;
              }}
              style={{ opacity: 0 }}
              onClick={() => selectDesk(definition.id)}
              className={`absolute left-0 top-0 ${cardWidthClass} select-none rounded-xl border px-3 py-2 shadow-lg backdrop-blur-md transition-colors cursor-pointer will-change-transform ${
                isLight
                  ? isSelected
                    ? 'bg-white border-sky-500 ring-2 ring-sky-500/30 text-slate-900'
                    : 'bg-white/94 border-slate-300/90 hover:border-sky-400 text-slate-900'
                  : isSelected
                    ? 'bg-slate-900/95 border-sky-400 ring-2 ring-sky-400/30 text-slate-100'
                    : 'bg-slate-900/90 border-slate-700 hover:border-slate-500 text-slate-100'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide uppercase"
                  style={{
                    backgroundColor: isLight
                      ? `${definition.accentHex}18`
                      : `${definition.accentHex}28`,
                    color: definition.accentHex,
                  }}
                >
                  {definition.badgeLabel}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${getPillClass(theme, themeMode)}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${theme.dotClass}`} />
                  {theme.label}
                </span>
              </div>

              <div className="mt-1 flex items-center justify-between gap-1.5">
                <span className="text-xs font-bold truncate">{definition.title}</span>
                {theme.isBusy && desk.activeTaskId ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void interruptTask(desk.activeTaskId!);
                    }}
                    className="inline-flex items-center gap-0.5 rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow hover:bg-rose-500 cursor-pointer shrink-0"
                  >
                    <OctagonX className="h-2.5 w-2.5" />
                    NGẮT
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openAssignModal(definition.id);
                    }}
                    className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer shrink-0 ${
                      isLight
                        ? 'bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200'
                        : 'bg-slate-800 text-sky-300 hover:bg-slate-700'
                    }`}
                  >
                    <Plus className="h-2.5 w-2.5" />
                    Giao
                  </button>
                )}
              </div>

              {/* Active Model & Lock Indicator Row */}
              <div className="mt-1 flex items-center justify-between gap-1.5 text-[10px]">
                <span className="truncate font-mono font-semibold text-sky-600">
                  {modelConfig.model ?? 'Mặc định App'} · {modelConfig.effort}
                </span>
                {lockedPaths.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-700 shrink-0">
                    <Lock className="h-2.5 w-2.5" />
                    {lockedPaths.length}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
