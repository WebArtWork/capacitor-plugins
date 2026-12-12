import { registerPlugin } from '@capacitor/core';

import type { GoogleMapsBridge } from './bridge';
import type {
  CreateMapOptions,
  GoogleMapApi,
  GoogleMapInstance,
} from './definitions';
import { GoogleMap as MapImplementation } from './map';

// Android and iOS draw native maps; the web and Electron use the Maps JavaScript API.
const loadWeb = () => import('./web').then(m => new m.GoogleMapsWeb());
const bridge = registerPlugin<GoogleMapsBridge>('WawjsGoogleMaps', {
  web: loadWeb,
  electron: loadWeb,
});

export const GoogleMap: GoogleMapApi = {
  create<T = unknown>(
    options: CreateMapOptions,
  ): Promise<GoogleMapInstance<T>> {
    return MapImplementation.create<T>(bridge, options);
  },
};

export { OVERLAY_ATTRIBUTE } from './layout';
export * from './definitions';
