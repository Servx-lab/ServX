import { buildModel, type SceneId } from "./models";

export interface Built {
  id: SceneId;
  buffer: ArrayBuffer;
  count: number;
}

// Builds models beside the page, so scrolling never waits for one
self.onmessage = ({ data: id }: MessageEvent<SceneId>) => {
  const built: Built = { id, ...buildModel(id) };
  self.postMessage(built, { transfer: [built.buffer] });
};
