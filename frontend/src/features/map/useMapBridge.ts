import { useEffect, useRef, useState } from 'react';
import type { FromMap, MapProps, ToMap } from './types';

/** Shared by the browser and device maps: sends data when the page is ready and handles its replies. */
export function useMapBridge(props: MapProps, post: (message: string) => void): (raw: string) => void {
  const [ready, setReady] = useState(false);
  const latest = useRef({ props, post });
  useEffect(() => {
    latest.current = { props, post };
  });
  const message: ToMap = { type: 'data', markers: props.markers, selected: props.selected ?? null, picking: props.onPick !== undefined, pick: props.pick ?? null };
  const text = JSON.stringify(message);
  useEffect(() => {
    if (ready) latest.current.post(text);
  }, [ready, text]);
  return (raw) => {
    let reply: FromMap;
    try {
      reply = JSON.parse(raw) as FromMap;
    } catch {
      return;
    }
    const { props: now } = latest.current;
    if (reply.type === 'ready') setReady(true);
    else if (reply.type === 'select') now.onSelect?.(reply.id);
    else if (reply.type === 'pick') now.onPick?.(Number(reply.latitude.toFixed(7)), Number(reply.longitude.toFixed(7)));
    else if (reply.type === 'tiles') now.onTiles?.(reply.available);
  };
}
