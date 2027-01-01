// The optional room host grants only this worker a path-specific socket.
// No invitation, key, role or plaintext ever enters this worker.
export {};
const scope = self as unknown as {
  onmessage: (event: MessageEvent) => void;
  postMessage: (data: unknown, transfers?: Transferable[]) => void;
  close: () => void;
};
let socket: WebSocket | undefined;
let matched = false;
let pending = 0;
let poll: number | undefined;
function stop() {
  clearTimeout(poll);
  socket?.close();
  scope.postMessage("stop");
  scope.close();
}
function drain() {
  if (socket?.readyState !== WebSocket.OPEN) return stop();
  if (socket.bufferedAmount > 0) {
    poll = setTimeout(drain, 12);
  } else {
    scope.postMessage(pending);
    pending = 0;
    poll = undefined;
  }
}
scope.onmessage = ({ data }) => {
  if (!(data instanceof ArrayBuffer) || !data.byteLength || data.byteLength > 16384) return stop();
  if (!socket) {
    if (data.byteLength !== 33 || ![1, 2].includes(new Uint8Array(data)[0])) return stop();
    const endpoint = new URL("/__ik_room", location.origin);
    endpoint.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = socket = new WebSocket(endpoint);
    ws.binaryType = "arraybuffer";
    ws.onopen = () => ws.send(data);
    ws.onclose = ws.onerror = stop;
    ws.onmessage = ({ data: bytes }) => {
      if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength || bytes.byteLength > 16384) return stop();
      if (!matched) {
        if (bytes.byteLength !== 1 || new Uint8Array(bytes)[0] !== 0) return stop();
        matched = true;
        scope.postMessage("matched");
      } else scope.postMessage(bytes, [bytes]);
    };
    return;
  }
  if (!matched || socket.readyState !== WebSocket.OPEN || pending + data.byteLength > 524288) return stop();
  socket.send(data);
  pending += data.byteLength;
  if (poll === undefined) poll = setTimeout(drain, 0);
};
