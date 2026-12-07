/**
 * 冒险岛风 2D RPG - 客户端音频驱动（2D 音效播放 + 防叠音冷却 + 服务端 BGM 同步）
 */

import type { ClientGlobals } from 'genshin-ts/runtime/lua'

import { SFX_COOLDOWNS, SFX_IDS, type SfxKey } from './audio_config'
import type { AudioTransport } from './world/types'

export interface AudioDriver extends AudioTransport {
  /** 标记客户端主入口已完成 `onStart`，允许向外发送服务端 BGM 同步信号 */
  setReady(this: void, ready: boolean): void
}

/**
 * 创建客户端音频驱动实例。
 * - SFX：直接调用 `lua.game.PlayAudio2D(audioId)`，未配置（`<= 0`）或静音时安全跳过。
 * - BGM：通过传入的 `sendBgmCmd` 经 `MapleSaveCmd` 转发给服务端调用 `modifyPlayerBackgroundMusic`。
 */
export function createAudioDriver(
  lua: ClientGlobals,
  sendBgmCmd: (this: void, kind: 'bgm_set' | 'bgm_pause' | 'bgm_vol', value: number) => void
): AudioDriver {
  let ready = false
  let lastMuted = false
  let activeBgmIndex = 0
  let pendingBgmIndex = 0
  let sentBgmOnServer = 0
  const lastSfxAt: Record<string, number> = {}

  function applyBgmPlayback(targetBgmIndex: number, muted: boolean): void {
    if (!ready) {
      pendingBgmIndex = targetBgmIndex
      return
    }
    if (muted) {
      if (sentBgmOnServer > 0) {
        sendBgmCmd('bgm_pause', 0)
      }
      return
    }
    if (targetBgmIndex <= 0) {
      if (sentBgmOnServer > 0) {
        sendBgmCmd('bgm_pause', 0)
        sentBgmOnServer = 0
      }
      return
    }
    if (sentBgmOnServer !== targetBgmIndex) {
      sentBgmOnServer = targetBgmIndex
      sendBgmCmd('bgm_set', targetBgmIndex)
    } else {
      sendBgmCmd('bgm_pause', 1)
    }
  }

  return {
    setReady(nextReady: boolean): void {
      ready = nextReady
      if (ready && pendingBgmIndex !== 0) {
        const nextIdx = pendingBgmIndex
        pendingBgmIndex = 0
        activeBgmIndex = nextIdx
        applyBgmPlayback(activeBgmIndex, lastMuted)
      }
    },

    playSfx(key: SfxKey, worldTime: number, muted: boolean): void {
      if (muted) return
      const audioId = SFX_IDS[key]
      if (audioId <= 0) return

      const cd = SFX_COOLDOWNS[key]
      if (cd !== undefined && cd > 0) {
        const prevAt = lastSfxAt[key]
        if (prevAt !== undefined && worldTime - prevAt < cd) {
          return
        }
      }
      lastSfxAt[key] = worldTime
      lua.game.PlayAudio2D(audioId)
    },

    syncBgm(bgmIndex: number, muted: boolean): void {
      lastMuted = muted
      if (!ready) {
        pendingBgmIndex = bgmIndex
        return
      }
      if (bgmIndex === activeBgmIndex && (bgmIndex <= 0 || sentBgmOnServer === bgmIndex)) {
        return
      }
      activeBgmIndex = bgmIndex
      applyBgmPlayback(activeBgmIndex, muted)
    },

    setMuted(muted: boolean): void {
      lastMuted = muted
      if (!ready) return
      applyBgmPlayback(activeBgmIndex, muted)
    }
  }
}
