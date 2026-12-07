// @gsts:signals

import { defineSignal } from 'genshin-ts/runtime/core'

export const Signal = {
  MapleMpDown: defineSignal('MapleMpDown', [
    ['from_pid', 'int'],
    ['kind', 'str'],
    ['data', 'str']
  ]),
  MapleMpRoster: defineSignal('MapleMpRoster', [
    ['your_pid', 'int'],
    ['host_pid', 'int'],
    ['pids', 'int_list'],
    ['names', 'str_list']
  ]),
  MapleMpUp: defineSignal('MapleMpUp', [
    ['from_pid', 'int'],
    ['target_pid', 'int'],
    ['kind', 'str'],
    ['data', 'str']
  ]),
  MapleStageExit: defineSignal('MapleStageExit', [])
} as const
