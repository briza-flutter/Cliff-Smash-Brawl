import type { GstsConfig } from 'genshin-ts'

/**
 * 注入开关由环境变量决定，同一份配置两台机器通用（见 docs/DUAL_MACHINE_WORKFLOW.md）：
 * - Mac：不设 GSTS_MAP_ID，`npm run build` 只编译不注入
 * - Windows：设置 GSTS_MAP_ID（`npm run maps` 查），`npm run build` / `npm run dev` 编译后注入该存档
 * 测试版本地图id=1073741831 正式版本id=1073741833
 */
const mapId = Number(process.env.GSTS_MAP_ID ?? '1073741849')
const playerId = Number(process.env.GSTS_PLAYER_ID ?? '')

const config: GstsConfig = {
  compileRoot: '.',
  entries: ['./src'],
  outDir: './dist',
  lang: 'zh-CN',
  ...(mapId > 0
    ? {
        inject: {
          gameRegion: process.env.GSTS_GAME_REGION === 'Global' ? 'Global' : 'China',
          ...(playerId > 0 ? { playerId } : {}),
          mapId
        }
      }
    : {})
}

export default config
