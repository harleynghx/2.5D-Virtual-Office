export const ZOOM_STEPS = [1.55, 1.95, 2.4, 2.95, 3.55, 4.2] as const;

export type ViewMode = '2d' | '2.5d';

export interface CameraState {
  x: number; // world px at viewport center
  y: number; // world px at viewport center
  baseScale: number; // auto-computed scale so zoomIndex=0 fits entire office
  zoomIndex: number; // index into ZOOM_STEPS
  viewMode: ViewMode;
  yaw: number; // current animated yaw (radians)
  yawTarget: number; // target yaw (radians)
  squash: number; // 1.0 in flat 2D, 0.70 in 2.5D diorama
  spacing: number; // vertical z lift factor (1.0)
}

const VIEW_PREFS_KEY = 'vo:view-prefs:v1';
const DEFAULT_DIORAMA_YAW = (-30 * Math.PI) / 180;
const DIORAMA_SQUASH = 0.7;

export function getZoomScale(camera: CameraState): number {
  return camera.baseScale * ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, camera.zoomIndex))];
}

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function loadInitialCameraState(centerX: number, centerY: number): CameraState {
  let viewMode: ViewMode = '2.5d';
  let yawTarget = DEFAULT_DIORAMA_YAW;
  try {
    const raw = localStorage.getItem(VIEW_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { viewMode?: ViewMode; yawTarget?: number };
      if (parsed.viewMode === '2d' || parsed.viewMode === '2.5d') {
        viewMode = parsed.viewMode;
      }
      if (typeof parsed.yawTarget === 'number' && Number.isFinite(parsed.yawTarget)) {
        yawTarget = wrapAngle(parsed.yawTarget);
      }
    }
  } catch {
    // ignore storage errors
  }

  const is2D = viewMode === '2d';
  return {
    x: centerX,
    y: centerY,
    baseScale: 1,
    zoomIndex: 0,
    viewMode,
    yaw: is2D ? 0 : yawTarget,
    yawTarget: is2D ? DEFAULT_DIORAMA_YAW : yawTarget,
    squash: is2D ? 1 : DIORAMA_SQUASH,
    spacing: 1,
  };
}

function saveViewPrefs(cam: CameraState): void {
  try {
    localStorage.setItem(
      VIEW_PREFS_KEY,
      JSON.stringify({ viewMode: cam.viewMode, yawTarget: cam.yawTarget })
    );
  } catch {
    // ignore
  }
}

export function computeFitScale(
  cam: CameraState,
  layoutWidthPx: number,
  layoutHeightPx: number,
  viewW: number,
  viewH: number,
  minScale = 1.25
): number {
  if (viewW <= 0 || viewH <= 0) return 1;
  const cs = Math.abs(Math.cos(cam.yaw));
  const sn = Math.abs(Math.sin(cam.yaw));
  const boundW = layoutWidthPx * cs + layoutHeightPx * sn;
  const boundH = (layoutWidthPx * sn + layoutHeightPx * cs) * cam.squash + 64;

  const availW = Math.max(200, viewW - 24);
  const availH = Math.max(180, viewH - 36);
  const raw = Math.min(availW / Math.max(1, boundW), availH / Math.max(1, boundH));
  const clamped = Math.max(minScale, Math.min(2.5, raw));
  return Math.round(clamped * 20) / 20;
}

export function stepCamera(cam: CameraState, forceFlat: boolean, dtMs: number): boolean {
  const flat = forceFlat || cam.viewMode === '2d';
  const targetYaw = flat ? 0 : cam.yawTarget;
  const targetSquash = flat ? 1.0 : DIORAMA_SQUASH;
  const targetSpacing = 1.0;

  const k = Math.min(1, Math.max(0.05, dtMs / 140));
  let moving = false;

  const dy = wrapAngle(targetYaw - cam.yaw);
  if (Math.abs(dy) > 0.0015) {
    cam.yaw = wrapAngle(cam.yaw + dy * k);
    moving = true;
  } else {
    cam.yaw = targetYaw;
  }

  if (Math.abs(targetSquash - cam.squash) > 0.002) {
    cam.squash += (targetSquash - cam.squash) * k;
    moving = true;
  } else {
    cam.squash = targetSquash;
  }

  if (Math.abs(targetSpacing - cam.spacing) > 0.002) {
    cam.spacing += (targetSpacing - cam.spacing) * k;
    moving = true;
  } else {
    cam.spacing = targetSpacing;
  }

  return moving;
}

export function rotateCamera(cam: CameraState, steps: number, persist = true): void {
  cam.viewMode = '2.5d';
  const stepRad = Math.PI / 4; // 45 degrees
  const snapped = Math.round(cam.yawTarget / stepRad) * stepRad;
  cam.yawTarget = wrapAngle(snapped + steps * stepRad);
  if (persist) {
    saveViewPrefs(cam);
  }
}

export function toggleViewMode(cam: CameraState): ViewMode {
  if (cam.viewMode === '2d') {
    cam.viewMode = '2.5d';
    if (Math.abs(cam.yawTarget) < 1e-4) {
      cam.yawTarget = DEFAULT_DIORAMA_YAW;
    }
  } else {
    cam.viewMode = '2d';
  }
  saveViewPrefs(cam);
  return cam.viewMode;
}

export function isCameraFlat(cam: CameraState): boolean {
  return cam.squash > 0.992 && Math.abs(cam.yaw) < 0.002;
}

export function projectWorld(
  wx: number,
  wy: number,
  wz: number,
  cam: CameraState,
  viewW: number,
  viewH: number
): { sx: number; sy: number; depth: number } {
  const dx = wx - cam.x;
  const dy = wy - cam.y;
  const cs = Math.cos(cam.yaw);
  const sn = Math.sin(cam.yaw);
  const vx = dx * cs - dy * sn;
  const vy = dx * sn + dy * cs;
  const scale = getZoomScale(cam);

  return {
    sx: viewW / 2 + vx * scale,
    sy: viewH / 2 + (vy * cam.squash - wz * cam.spacing) * scale,
    depth: vy * cam.spacing + wz * cam.squash,
  };
}

export function unprojectScreen(
  sx: number,
  sy: number,
  cam: CameraState,
  viewW: number,
  viewH: number,
  wz = 0
): { wx: number; wy: number } {
  const scale = getZoomScale(cam);
  const cs = Math.cos(cam.yaw);
  const sn = Math.sin(cam.yaw);

  const vx = (sx - viewW / 2) / scale;
  const vy = ((sy - viewH / 2) / scale + wz * cam.spacing) / cam.squash;

  return {
    wx: cam.x + vx * cs + vy * sn,
    wy: cam.y - vx * sn + vy * cs,
  };
}

export function screenDeltaToWorld(
  dx: number,
  dy: number,
  cam: CameraState
): { dwx: number; dwy: number } {
  const scale = getZoomScale(cam);
  const cs = Math.cos(cam.yaw);
  const sn = Math.sin(cam.yaw);
  const vx = dx / scale;
  const vy = dy / (scale * cam.squash);
  return {
    dwx: vx * cs + vy * sn,
    dwy: -vx * sn + vy * cs,
  };
}

/** Compute world camera (x, y) so a point at world (wx, wy, wz) renders at exact screen center. */
export function getCenteredCameraTarget(
  cam: CameraState,
  wx: number,
  wy: number,
  wz = 0
): { x: number; y: number } {
  const elevBlend = Math.max(0, Math.min(1, (1 - cam.squash) / 0.3));
  const effectiveWz = wz * elevBlend;
  const vy = (effectiveWz * cam.spacing) / Math.max(0.1, cam.squash);
  return {
    x: wx - vy * Math.sin(cam.yaw),
    y: wy - vy * Math.cos(cam.yaw),
  };
}

export function fitCameraToOffice(
  cam: CameraState,
  layoutWidthPx: number,
  layoutHeightPx: number,
  viewW: number,
  viewH: number,
  minScale = 1.25
): number {
  cam.baseScale = computeFitScale(cam, layoutWidthPx, layoutHeightPx, viewW, viewH, minScale);
  cam.x = layoutWidthPx / 2;
  cam.y = layoutHeightPx / 2;
  cam.zoomIndex = 0;
  return 0;
}
