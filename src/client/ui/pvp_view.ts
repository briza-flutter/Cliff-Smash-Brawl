/**
 * 单人 PVP 训练场视图（木桩行为/AI 对手切换、输出统计与离开入口）
 */

import type { ClientUIBaseControl, CursorEventType } from 'genshin-ts/runtime/lua'

import { getHeroProto } from '../characters/index'
import { getPvpStatsSummary } from '../world/pvp'
import { getPvpDummyBehaviorLabel, getPvpStatModeLabel } from '../world/pvp_rules'
import type { MapleWorld, PvpPanelAction } from '../world/types'
import type { PixelKit, PxButton, PxFrame, PxText } from './pixel_kit'
import type { ClickableControl, HoverController } from './ui_kit'
import { PX_FONT, PX_WHITE, resolveUiTheme } from './ui_theme'

export interface PvpViewCallbacks {
  onPanelAction(this: void, action: PvpPanelAction): void
}

type PvpCursorBinder = (
  this: void,
  control: ClickableControl,
  event: CursorEventType,
  callback: (this: void) => void
) => void

export interface PvpView {
  init(
    this: void,
    pk: PixelKit,
    trainRoot: ClientUIBaseControl,
    bindCursor: PvpCursorBinder,
    trainHover: HoverController | undefined,
    callbacks: PvpViewCallbacks
  ): void
  render(this: void, world: MapleWorld): void
}

export function createPvpView(): PvpView {
  let rootGrp: ReturnType<PixelKit['group']> | undefined
  let frame: PxFrame | undefined
  let titleText: PxText | undefined
  let statsText: PxText | undefined
  let modeBtn: PxButton | undefined
  let behBtn: PxButton | undefined
  let aiHeroBtn: PxButton | undefined
  let refillSpBtn: PxButton | undefined
  let resetStatsBtn: PxButton | undefined
  let switchHeroBtn: PxButton | undefined
  let visible = false
  let lastSig = ''

  return {
    init(
      pk: PixelKit,
      trainRoot: ClientUIBaseControl,
      bindCursor: PvpCursorBinder,
      trainHover: HoverController | undefined,
      callbacks: PvpViewCallbacks
    ): void {
      const g = pk.group(trainRoot, 'PxPvpTrainRoot')
      const p = g.ctrl ?? trainRoot
      rootGrp = g
      frame = pk.frame(p, 'PxPvpTrainFrame')
      frame.setActive(true)
      titleText = pk.text(p, 'PxPvpTrainTitle', PX_FONT.BADGE, 'left', 'middle')
      titleText.setActive(true)
      statsText = pk.text(p, 'PxPvpTrainStats', PX_FONT.CAPTION, 'left', 'top')
      statsText.setActive(true)

      modeBtn = pk.button(p, 'PxPvpModeBtn', bindCursor, trainHover, () => {
        callbacks.onPanelAction('toggle_mode')
      })
      behBtn = pk.button(p, 'PxPvpBehBtn', bindCursor, trainHover, () => {
        callbacks.onPanelAction('cycle_behavior')
      })
      aiHeroBtn = pk.button(p, 'PxPvpAiHeroBtn', bindCursor, trainHover, () => {
        callbacks.onPanelAction('cycle_ai')
      })
      refillSpBtn = pk.button(p, 'PxPvpRefillSpBtn', bindCursor, trainHover, () => {
        callbacks.onPanelAction('refill_sp')
      })
      resetStatsBtn = pk.button(p, 'PxPvpResetStatsBtn', bindCursor, trainHover, () => {
        callbacks.onPanelAction('reset_stats')
      })
      switchHeroBtn = pk.button(p, 'PxPvpSwitchHeroBtn', bindCursor, trainHover, () => {
        callbacks.onPanelAction('switch_hero')
      })
      modeBtn.setActive(true)
      behBtn.setActive(true)
      aiHeroBtn.setActive(true)
      refillSpBtn.setActive(true)
      resetStatsBtn.setActive(true)
      switchHeroBtn.setActive(true)
      g.setActive(false)
    },

    render(world: MapleWorld): void {
      const show = world.pvp.phase === 'training' && world.currentMap.id === 'pvp_arena'
      if (show !== visible) {
        visible = show
        rootGrp?.setActive(show)
        if (!show) lastSig = ''
      }
      if (!show) return

      const t = resolveUiTheme(world)
      const s = getPvpStatsSummary(world)
      const beh = world.pvp.dummy.behavior
      const mode = world.pvp.statMode
      const aiHero = world.pvp.ai.heroId
      const pHero = world.player.heroId
      const sig = `${t.id}|${beh}|${mode}|${aiHero}|${pHero}|${s.totalDmg}|${s.recentDps}|${s.peakDps}|${s.currentComboHits}|${s.maxSingleHit}`
      if (sig === lastSig) return
      lastSig = sig

      const bx = 942
      const by = 60
      const bw = 290
      const bh = 216
      frame?.set(bx, by, bw, bh, t, t.fill, t.fillShade)
      titleText?.setRect(bx + 12, by + 8, bw - 24, 24)
      titleText?.setColor(PX_WHITE)
      titleText?.setText('◆ 决斗竞技场 · 单人训练')

      statsText?.setRect(bx + 12, by + 36, bw - 24, 62)
      statsText?.setColor(t.sub)
      statsText?.setText(
        `秒伤 ${s.recentDps}  峰值 ${s.peakDps}  总伤 ${s.totalDmg}\n` +
          `连击 ${s.currentComboHits} (最高 ${s.maxComboHits})  单击 ${s.maxSingleHit}  暴击 ${s.critRatePct}%`
      )

      const w1 = 128
      modeBtn?.layout(bx + 12, by + 104, w1, 28)
      modeBtn?.style(t, 'secondary', 'idle', getPvpStatModeLabel(mode), PX_FONT.CAPTION)
      behBtn?.layout(bx + 148, by + 104, w1, 28)
      behBtn?.style(t, 'gold', 'idle', getPvpDummyBehaviorLabel(beh), PX_FONT.CAPTION)

      aiHeroBtn?.layout(bx + 12, by + 138, w1, 28)
      aiHeroBtn?.style(t, 'secondary', 'idle', `对手:${getHeroProto(aiHero).name}`, PX_FONT.CAPTION)
      refillSpBtn?.layout(bx + 148, by + 138, w1, 28)
      refillSpBtn?.style(t, 'primary', 'idle', '回满 SP', PX_FONT.CAPTION)

      resetStatsBtn?.layout(bx + 12, by + 172, w1, 28)
      resetStatsBtn?.style(t, 'secondary', 'idle', '清零统计', PX_FONT.CAPTION)
      switchHeroBtn?.layout(bx + 148, by + 172, w1, 28)
      switchHeroBtn?.style(t, 'secondary', 'idle', `切角:${getHeroProto(pHero).name}`, PX_FONT.CAPTION)
    }
  }
}
