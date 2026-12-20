import type { PrevizShotTransition, PrevizSnap } from "./previz";

export type ShotSize = "establishing" | "wide" | "full" | "medium" | "close-up" | "extreme-close-up" | "insert";
export type CameraAngle = "eye-level" | "low" | "high" | "overhead" | "dutch" | "point-of-view";
export type ShotTransition = PrevizShotTransition;
export type ContinuitySeverity = "review" | "info";

export interface ShotContinuityFinding {
  shotId: string;
  severity: ContinuitySeverity;
  category: "cast" | "set" | "lighting" | "screen-direction";
  message: string;
}

const actorKey = (actor: any) => actor?.soulId || actor?.id || String(actor?.label ?? "").trim().toLowerCase();
const propKey = (prop: any) => prop?.id || String(prop?.label ?? "").trim().toLowerCase();
const distance = (a: number[] = [], b: number[] = []) => Math.sqrt(a.reduce((sum, value, i) => sum + (value - (b[i] ?? 0)) ** 2, 0));

/**
 * Advisory continuity scan for adjacent planned shots. It intentionally does not call a change
 * an error: reverses, relighting, and changed blocking can all be deliberate editorial choices.
 */
export function analyzeShotContinuity(shots: PrevizSnap[]): ShotContinuityFinding[] {
  const findings: ShotContinuityFinding[] = [];
  for (let index = 1; index < shots.length; index++) {
    const previous = shots[index - 1];
    const current = shots[index];
    const before = previous.sceneSnapshot;
    const after = current.sceneSnapshot;
    if (!before || !after) {
      findings.push({ shotId: current.id, severity: "info", category: "set", message: "One shot lacks a frozen scene snapshot, so character, prop, environment, and lighting continuity could not be compared." });
      continue;
    }

    const beforeActors = new Map((before.actors ?? []).filter((actor) => actor.visible !== false).map((actor) => [actorKey(actor), actor]));
    const afterActors = new Map((after.actors ?? []).filter((actor) => actor.visible !== false).map((actor) => [actorKey(actor), actor]));
    for (const [key, actor] of afterActors) {
      const prior = beforeActors.get(key);
      if (!prior) {
        findings.push({ shotId: current.id, severity: "review", category: "cast", message: `${actor.label || "A visible character"} appears in this shot but not the preceding shot.` });
        continue;
      }
      if (prior.species !== actor.species || prior.color !== actor.color || prior.costume !== actor.costume || prior.appearanceNotes !== actor.appearanceNotes || distance(Array.isArray(prior.scale) ? prior.scale : [prior.scale, prior.scale, prior.scale], Array.isArray(actor.scale) ? actor.scale : [actor.scale, actor.scale, actor.scale]) > 0.2) {
        findings.push({ shotId: current.id, severity: "review", category: "cast", message: `${actor.label || "A character"} has a changed visual blockout (species, color, or scale).` });
      }
      if (distance(prior.position, actor.position) > 2.5) {
        findings.push({ shotId: current.id, severity: "info", category: "cast", message: `${actor.label || "A character"} moves noticeably between shot snapshots; confirm the blocking is intentional.` });
      }
    }
    for (const [key, actor] of beforeActors) {
      if (!afterActors.has(key)) findings.push({ shotId: current.id, severity: "info", category: "cast", message: `${actor.label || "A character"} is absent from this shot; check whether the exit or cut is intended.` });
    }

    const beforeProps = new Map((before.props ?? []).filter((prop) => prop.visible !== false).map((prop) => [propKey(prop), prop]));
    const afterProps = new Map((after.props ?? []).filter((prop) => prop.visible !== false).map((prop) => [propKey(prop), prop]));
    for (const [key, prop] of afterProps) {
      const prior = beforeProps.get(key);
      if (prior && (prior.shape !== prop.shape || distance(prior.position, prop.position) > 2.5)) {
        findings.push({ shotId: current.id, severity: "info", category: "set", message: `${prop.label || "A prop"} changes shape or shifts noticeably; verify prop continuity.` });
      }
    }
    for (const [key, prop] of beforeProps) {
      if (!afterProps.has(key)) findings.push({ shotId: current.id, severity: "info", category: "set", message: `${prop.label || "A prop"} from the previous shot is missing.` });
    }
    if (before.setPreset !== after.setPreset || before.name !== after.name) {
      findings.push({ shotId: current.id, severity: "info", category: "set", message: `The set changes from “${before.name}” to “${after.name}”.` });
    }
    if (before.lightPreset !== after.lightPreset || Math.abs((before.exposure ?? 1) - (after.exposure ?? 1)) >= 0.3) {
      findings.push({ shotId: current.id, severity: "review", category: "lighting", message: "Lighting preset or exposure changes materially from the preceding shot." });
    }
    if (previous.timeOfDay && current.timeOfDay && previous.timeOfDay.trim().toLowerCase() !== current.timeOfDay.trim().toLowerCase()) {
      findings.push({ shotId: current.id, severity: "review", category: "lighting", message: `Time of day changes from “${previous.timeOfDay}” to “${current.timeOfDay}”. Confirm the change is intentional.` });
    }
    if (previous.atmosphere && current.atmosphere && previous.atmosphere.trim().toLowerCase() !== current.atmosphere.trim().toLowerCase()) {
      findings.push({ shotId: current.id, severity: "info", category: "set", message: `Atmosphere changes from “${previous.atmosphere}” to “${current.atmosphere}”; review haze, weather, and mood continuity.` });
    }
    if (previous.screenDirection && current.screenDirection && previous.screenDirection !== "static" && current.screenDirection !== "static" && current.screenDirection !== "intentional-reverse" && previous.screenDirection !== current.screenDirection) {
      findings.push({ shotId: current.id, severity: "review", category: "screen-direction", message: `Screen direction changes from ${previous.screenDirection} to ${current.screenDirection} without an intentional-reverse marker.` });
    }

    const a = previous.cameraSnapshot;
    const b = current.cameraSnapshot;
    if (a && b) {
      const ax = a.target[0] - a.position[0];
      const az = a.target[2] - a.position[2];
      const bx = b.target[0] - b.position[0];
      const bz = b.target[2] - b.position[2];
      const magA = Math.hypot(ax, az);
      const magB = Math.hypot(bx, bz);
      if (magA > 0.01 && magB > 0.01 && (ax * bx + az * bz) / (magA * magB) < -0.35) {
        findings.push({ shotId: current.id, severity: "review", category: "screen-direction", message: "Camera direction crosses the previous axis. Check screen direction or mark this as an intentional reverse." });
      }
    }
  }
  return findings;
}

export function shotGenerationPrompt(shot: PrevizSnap): string {
  const notes = [
    shot.subject && `Subject / blocking: ${shot.subject}`,
    shot.shotSize && `Shot size: ${shot.shotSize}`,
    shot.cameraAngle && `Camera angle: ${shot.cameraAngle}`,
    shot.dialogue && `Dialogue: ${shot.dialogue}`,
    shot.soundEffects && `Sound: ${shot.soundEffects}`,
    shot.timeOfDay && `Time of day: ${shot.timeOfDay}`,
    shot.atmosphere && `Atmosphere: ${shot.atmosphere}`,
    shot.screenDirection && shot.screenDirection !== "static" && `Screen direction: ${shot.screenDirection === "intentional-reverse" ? "intentional axis reversal" : shot.screenDirection}`,
    shot.lightingNotes && `Lighting: ${shot.lightingNotes}`,
    shot.transition && shot.transition !== "cut" && `Transition into next shot: ${shot.transition}`,
  ].filter(Boolean);
  return [shot.prompt.trim(), ...notes].filter(Boolean).join("\n");
}

export function totalPlannedDuration(shots: PrevizSnap[]): number {
  return shots.reduce((total, shot) => total + Math.max(0, Number(shot.durationSec) || 0), 0);
}
