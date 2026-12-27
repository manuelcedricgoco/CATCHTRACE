import { useRef } from 'react';
import { Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { MAP_HTML } from './document';
import type { MapProps } from './types';
import { useMapBridge } from './useMapBridge';

// A real origin gives the page lasting storage for tiles and a referrer, which OpenStreetMap asks for.
const ORIGIN = 'https://app.catchtrace.local/';

export function LeafletMap(props: MapProps) {
  const view = useRef<WebView<object>>(null);
  const receive = useMapBridge(props, (message) => view.current?.injectJavaScript(`window.receive(${JSON.stringify(message)});true;`));
  return (
    <WebView<object>
      ref={view}
      source={{ html: MAP_HTML, baseUrl: ORIGIN }}
      originWhitelist={[ORIGIN.slice(0, -1), 'about:*']}
      onMessage={(event) => receive(event.nativeEvent.data)}
      onShouldStartLoadWithRequest={({ url }) => {
        if (url.startsWith(ORIGIN) || url.startsWith('about:') || url.startsWith('data:')) return true;
        void Linking.openURL(url);
        return false;
      }}
      applicationNameForUserAgent="CATCHTRACE/1.0"
      domStorageEnabled
      nestedScrollEnabled
      style={{ flex: 1, backgroundColor: '#dfe8ef' }}
    />
  );
}
