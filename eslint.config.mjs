import baseConfig from 'genshin-ts/configs/eslint/full.mjs'

export default [
  ...baseConfig,
  {
    rules: {
      'gsts/lua-modulo': 'off'
    }
  }
]
