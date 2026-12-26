import type { AgentState } from '../data/types';

/** What the camera and the gun in hand are doing this frame, for the first-person gun (#650) */
export interface FpsGunView {
  /** The lens is at the eyes with the body hidden: [C] first person on foot, or indoors */
  firstPerson: boolean;
  /** Sitting or looking through a telescope: first person, but the hands are busy */
  viewPose: boolean;
  carryingBulk: boolean;
  /** A debug or free camera is in charge */
  freeCamera: boolean;
  /** How the third-person body would hold its gun (gunFx.gunPose) */
  gunPose: 'none' | 'concealed' | 'low' | 'aim';
}

/** The first-person gun shows when your own body would be showing it, but the camera has hidden the body */
export function showsFpsGun(view: FpsGunView, me: Pick<AgentState, 'alive' | 'vehicleId' | 'maskUp'>): boolean {
  return view.firstPerson && !view.viewPose && !view.carryingBulk && !view.freeCamera && me.alive && !me.vehicleId && !me.maskUp &&
    (view.gunPose === 'low' || view.gunPose === 'aim');
}
