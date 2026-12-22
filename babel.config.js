module.exports = function (api) {
  const platform = api.caller((caller) => (caller ? caller.platform : undefined));
  api.cache.using(() => platform || 'unknown');

  const plugins = [];
  if (platform !== 'web') {
    plugins.push('./scripts/babel-plugin-lucide-direct');
  }
  plugins.push('react-native-reanimated/plugin');

  return {
    presets: ['babel-preset-expo'],
    plugins,
  };
};
