import { SettlementStatus } from 'genshin-ts/definitions/enum'
import { g } from 'genshin-ts/runtime/core'

import { Signal } from '../resources/signals'

type PlayerTarget = Parameters<typeof sendLua>[0]

function gstsServerTryAutoMarkSafeExit(alreadyMarked: bigint, rosterChanged: boolean): bigint {
  let nextMarked = alreadyMarked
  const elapsedSec = gsts.f.queryGameTimeElapsed()
  if (elapsedSec >= 120n && (alreadyMarked === 0n || rosterChanged)) {
    const players = gsts.f.getListOfPlayerEntitiesOnTheField()
    for (const p of players) {
      gsts.f.setPlayerEscapeValidity(p, true)
      gsts.f.setPlayerSettlementSuccessStatus(p, SettlementStatus.Victory)
    }
    nextMarked = 1n
  }
  return nextMarked
}

function gstsServerMpSyncRoster(forceAll: boolean, prevDigest: bigint): bigint {
  const players = gsts.f.getListOfPlayerEntitiesOnTheField()
  const pids = gsts.f.emptyList('int')
  const names = gsts.f.emptyList('str')
  let minPid = 9999n
  let digest = 0n

  for (const p of players) {
    const guid = gsts.f.queryGuidByEntity(p)
    const pid = gsts.f.getPlayerIdByPlayerGuid(guid)
    const nickname = gsts.f.getPlayerNickname(p)
    pids.push(pid)
    names.push(nickname)
    if (pid > 0n && pid < minPid) {
      minPid = pid
    }
    digest = digest * 131n + pid + 100003n
  }

  if (minPid === 9999n) {
    minPid = 1n
  }

  if (forceAll || digest !== prevDigest) {
    for (const p of players) {
      const guid = gsts.f.queryGuidByEntity(p)
      const myPid = gsts.f.getPlayerIdByPlayerGuid(guid)
      sendLua(p as unknown as PlayerTarget, Signal.MapleMpRoster, myPid, minPid, pids, names)
    }
  }

  return digest
}

g.server({
  id: 1073741825,
  name: 'CliffBrawlSync',
  variables: {
    mpRosterDigest: 0n,
    safeExitMarked: 0n
  }
})
  .on('whenEntityIsCreated', (evt, f) => {
    f.startTimer(evt.eventSourceEntity, 'mp_roster_tick', true, [2.0])
  })
  .on('whenTimerIsTriggered', (evt, f) => {
    if (evt.timerName === 'mp_roster_tick') {
      const prevDigest = f.get('mpRosterDigest')
      const nextDigest = gstsServerMpSyncRoster(false, prevDigest)
      const rosterChanged = nextDigest !== prevDigest
      if (rosterChanged) {
        f.set('mpRosterDigest', nextDigest)
      }
      const prevSafeMarked = f.get('safeExitMarked')
      const nextSafeMarked = gstsServerTryAutoMarkSafeExit(prevSafeMarked, rosterChanged)
      if (nextSafeMarked !== prevSafeMarked) {
        f.set('safeExitMarked', nextSafeMarked)
      }
    }
  })
  .onSignal(Signal.MapleMpUp, (evt, f) => {
    if (evt.params.target_pid > 0n) {
      const targetEntity = player(evt.params.target_pid)
      if (f.queryIfEntityIsOnTheField(targetEntity)) {
        sendLua(
          targetEntity as unknown as PlayerTarget,
          Signal.MapleMpDown,
          evt.params.from_pid,
          evt.params.kind,
          evt.params.data
        )
      }
    } else if (evt.params.target_pid < 0n) {
      const prevDigest = f.get('mpRosterDigest')
      const nextDigest = gstsServerMpSyncRoster(true, prevDigest)
      const rosterChanged = nextDigest !== prevDigest
      if (rosterChanged) {
        f.set('mpRosterDigest', nextDigest)
      }
      const prevSafeMarked = f.get('safeExitMarked')
      const nextSafeMarked = gstsServerTryAutoMarkSafeExit(prevSafeMarked, rosterChanged)
      if (nextSafeMarked !== prevSafeMarked) {
        f.set('safeExitMarked', nextSafeMarked)
      }
    }
  })
