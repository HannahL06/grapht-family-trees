/** Lays the map out off the main thread, so the page stays responsive. */
import { layoutMap } from './mapLayout'

self.onmessage = (event) => self.postMessage(layoutMap(event.data))
