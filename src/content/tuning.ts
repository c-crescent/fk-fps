/** Every number that affects feel. Metres, seconds, degrees. Edited live by the tuning panel. */
export const DEFAULT_TUNING = {
  runSpeed: 9.5,
  groundAccel: 13,
  friction: 9,
  airAccel: 4,
  gravity: 27,
  jumpHeight: 1.5,
  airJumps: 1,
  dashSpeed: 25,
  dashTime: 0.15,
  dashCooldown: 0.9,

  fireRate: 10,
  damage: 20,
  weakPointMultiplier: 2.5,
  spread: 0.25,
  spreadPerShot: 0.22,
  spreadMax: 2.2,
  spreadRecovery: 9,
  recoilUp: 0.55,
  recoilSide: 0.28,
  recoilRecovery: 11,
  magazine: 30,
  reloadTime: 1.1,

  fov: 100,
  headBob: 0.5,
  strafeTilt: 1.2,
  gunKick: 1,
  screenShake: 0.6,
}
export type Tuning = typeof DEFAULT_TUNING
export type TuningKey = keyof Tuning

export interface TuningField { key: TuningKey; label: string; min: number; max: number; step: number; unit?: string }

export const TUNING_GROUPS: { title: string; fields: TuningField[] }[] = [
  { title: 'Movement', fields: [
    { key: 'runSpeed', label: 'Run speed', min: 4, max: 18, step: 0.25, unit: 'm/s' },
    { key: 'groundAccel', label: 'Ground grip', min: 3, max: 30, step: 0.5 },
    { key: 'friction', label: 'Stopping power', min: 2, max: 20, step: 0.5 },
    { key: 'airAccel', label: 'Air control', min: 0, max: 15, step: 0.25 },
    { key: 'gravity', label: 'Gravity', min: 10, max: 50, step: 1, unit: 'm/s²' },
    { key: 'jumpHeight', label: 'Jump height', min: 0.5, max: 4, step: 0.1, unit: 'm' },
    { key: 'airJumps', label: 'Extra jumps', min: 0, max: 3, step: 1 },
    { key: 'dashSpeed', label: 'Dash speed', min: 10, max: 45, step: 1, unit: 'm/s' },
    { key: 'dashTime', label: 'Dash length', min: 0.05, max: 0.4, step: 0.01, unit: 's' },
    { key: 'dashCooldown', label: 'Dash cooldown', min: 0, max: 3, step: 0.1, unit: 's' },
  ] },
  { title: 'Gun', fields: [
    { key: 'fireRate', label: 'Fire rate', min: 2, max: 20, step: 0.5, unit: '/s' },
    { key: 'damage', label: 'Damage', min: 5, max: 100, step: 1 },
    { key: 'weakPointMultiplier', label: 'Weak point bonus', min: 1, max: 5, step: 0.25, unit: '×' },
    { key: 'spread', label: 'Base spread', min: 0, max: 3, step: 0.05, unit: '°' },
    { key: 'spreadPerShot', label: 'Spread per shot', min: 0, max: 1, step: 0.02, unit: '°' },
    { key: 'spreadMax', label: 'Maximum spread', min: 0, max: 8, step: 0.1, unit: '°' },
    { key: 'spreadRecovery', label: 'Spread recovery', min: 1, max: 25, step: 0.5 },
    { key: 'recoilUp', label: 'Recoil up', min: 0, max: 3, step: 0.05, unit: '°' },
    { key: 'recoilSide', label: 'Recoil sideways', min: 0, max: 2, step: 0.02, unit: '°' },
    { key: 'recoilRecovery', label: 'Recoil recovery', min: 1, max: 25, step: 0.5 },
    { key: 'magazine', label: 'Magazine', min: 5, max: 100, step: 1 },
    { key: 'reloadTime', label: 'Reload time', min: 0.3, max: 3, step: 0.1, unit: 's' },
  ] },
  { title: 'Camera', fields: [
    { key: 'fov', label: 'Field of view', min: 70, max: 125, step: 1, unit: '°' },
    { key: 'headBob', label: 'Head bob', min: 0, max: 2, step: 0.1 },
    { key: 'strafeTilt', label: 'Strafe tilt', min: 0, max: 5, step: 0.1, unit: '°' },
    { key: 'gunKick', label: 'Gun kick', min: 0, max: 3, step: 0.1 },
    { key: 'screenShake', label: 'Screen shake', min: 0, max: 2, step: 0.1 },
  ] },
]
