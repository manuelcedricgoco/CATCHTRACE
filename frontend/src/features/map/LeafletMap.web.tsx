import { useEffect, useRef } from 'react';
import { MAP_HTML } from './document';
import type { MapProps } from './types';
import { useMapBridge } from './useMapBridge';

export function LeafletMap(props: MapProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const receive = useMapBridge(props, (message) => frame.current?.contentWindow?.postMessage(message, window.location.origin));
  const handler = useRef(receive);
  useEffect(() => {
    handler.current = receive;
  });
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && typeof event.data === 'string') handler.current(event.data);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  return <iframe ref={frame} title="Map" srcDoc={MAP_HTML} style={{ border: 0, width: '100%', height: '100%', display: 'block' }} />;
}
