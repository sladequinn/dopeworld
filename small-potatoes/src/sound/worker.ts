import { renderJob, type JobReply, type JobRequest } from './jobs';

// The project compiles against DOM types, where `self` is a Window.
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<JobRequest>) => void) | null;
  postMessage(message: JobReply, transfer: Transferable[]): void;
};

scope.onmessage = ({ data }) => {
  const clip = renderJob(data);
  scope.postMessage({ id: data.id, clip }, clip.map((ch) => ch.buffer));
};
