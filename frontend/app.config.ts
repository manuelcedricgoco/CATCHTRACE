import type { ConfigContext, ExpoConfig } from 'expo/config';
import { AndroidConfig, type ConfigPlugin, withAndroidManifest } from 'expo/config-plugins';

/** Android refuses http:// addresses. Test builds may use one, to reach a server on the same network. */
const withPlainHttp: ConfigPlugin = (config) =>
  withAndroidManifest(config, (result) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(result.modResults).$['android:usesCleartextTraffic'] = 'true';
    return result;
  });

/** Everything fixed is in app.json. CATCHTRACE_ALLOW_HTTP is set in eas.json for test builds only. */
export default ({ config }: ConfigContext): ExpoConfig => {
  const app = config as ExpoConfig;
  return process.env.CATCHTRACE_ALLOW_HTTP === '1' ? withPlainHttp(app) : app;
};
