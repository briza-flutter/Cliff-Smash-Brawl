/**
 * 主角骨骼与纸娃娃渲染统一分发入口
 */

import type { PlayerState } from '../world/types'
import {
  getHeroKit,
  type HeroCombatBehavior,
  type HeroRigRenderer,
  type MoveBalanceDef
} from './combat_profiles'
import type { RigBox } from './rig_common'
import { renderPartsEntityRig } from './rig_utils'
import type { HeroProto } from './types'

export type { HeroRigRenderer }

export function appendHeroEntityRig(
  out: RigBox[],
  startIdx: number,
  p: PlayerState,
  heroProto: HeroProto,
  behavior: HeroCombatBehavior,
  moveDef: MoveBalanceDef,
  effTime: number,
  worldTime: number
): number {
  const kit = getHeroKit(heroProto.id)
  const renderer =
    behavior.rigKind === 'parts' || kit.renderRig === undefined
      ? renderPartsEntityRig
      : kit.renderRig
  return renderer(out, startIdx, p, heroProto, behavior, moveDef, effTime, worldTime)
}
