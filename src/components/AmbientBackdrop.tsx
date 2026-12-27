import { useState } from 'react';
import { classes } from '../lib/text';

type Layer = { src: string; isReady: boolean };
const empty: Layer = { src: '', isReady: false };

/**
 * A blurred glow of a poster behind the page. Two layers cross-fade, and a new poster shows only
 * once it has loaded. The picture is blurred small and then enlarged, which costs the TV far less
 * than blurring a whole screen.
 */
export function AmbientBackdrop({ src, isStrong }: { src: string; isStrong: boolean }) {
  const [layers, setLayers] = useState<[Layer, Layer]>([empty, empty]);
  const [front, setFront] = useState(0);
  const [shown, setShown] = useState<number | null>(null);
  const [current, setCurrent] = useState('');

  // The new poster goes into the layer at the back, which then becomes the front one.
  if (src !== current) {
    setCurrent(src);
    if (!src) setShown(null);
    else {
      const next = layers[front].src === src ? front : 1 - front;
      setFront(next);
      if (layers[next].src === src) {
        if (layers[next].isReady) setShown(next);
      } else replace(next, { src, isReady: false });
    }
  }

  function replace(index: number, layer: Layer) {
    setLayers(([first, second]) => (index === 0 ? [layer, second] : [first, layer]));
  }

  return (
    <div className={classes('ambient', isStrong && 'details')} aria-hidden="true">
      {layers.map((layer, index) => (
        <div key={index} className={classes('ambient-layer', shown === index && 'shown')}>
          {layer.src && (
            <img
              src={layer.src}
              alt=""
              decoding="async"
              onLoad={() => {
                replace(index, { ...layer, isReady: true });
                if (index === front && layer.src === src) setShown(index);
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
}
