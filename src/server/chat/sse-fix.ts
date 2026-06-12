/**
 * Workaround for a bridge ↔ OpenAI-SDK incompatibility.
 *
 * The local model bridge emits *empty* `data:` lines as keepalive heartbeats
 * while a model is still thinking (we see this with gpt-5.5, especially at
 * xhigh effort; the Claude families don't send them). The OpenAI SDK's SSE
 * decoder treats an empty `data:` line as a real message and runs
 * `JSON.parse("")` on it, which throws and aborts the *entire* stream before
 * the first token reaches the UI. Symptom in the API log:
 *
 *     Could not parse message into JSON:
 *     From chunk: [ 'data: ' ]
 *
 * pi-ai builds its OpenAI client with `new OpenAI({...})` and does NOT expose
 * a custom-fetch hook — but the SDK resolves `globalThis.fetch` on *every*
 * client construction (see openai/internal/shims.js `getDefaultFetch`). So we
 * patch the global fetch once at startup: for `text/event-stream` responses we
 * splice in a transform that drops empty `data:` frames and passes everything
 * else through byte-for-byte. Non-SSE requests (Gerrit, Issue Tracker, the
 * bridge's /v1/models) are returned untouched.
 *
 * This keeps the fix entirely in crbuddy — no patching of node_modules, and it
 * survives `npm install`.
 */

let installed = false;

/** Install the global-fetch SSE cleaner. Idempotent. */
export function installSseFix(): void {
  if (installed) return;
  installed = true;

  const original = globalThis.fetch;
  if (typeof original !== 'function') return; // nothing to wrap (shouldn't happen on Node ≥18)

  globalThis.fetch = async function patchedFetch(
    this: unknown,
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> {
    const res = await original.call(this, input as any, init as any);

    const ctype = res.headers.get('content-type') ?? '';
    if (!ctype.includes('text/event-stream') || !res.body) return res;

    const cleaned = res.body.pipeThrough(emptyDataFrameStripper());
    // Preserve status/headers; just swap the body for the filtered stream.
    return new Response(cleaned, {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  } as typeof fetch;
}

/**
 * A line-buffered transform that removes SSE frames whose data payload is
 * empty (`data:` or `data: ` with nothing after it). Real frames, comments,
 * the blank separator lines, and `[DONE]` all pass through unchanged, so the
 * SSE structure the SDK relies on stays intact. Streaming is not delayed:
 * each complete line is forwarded the moment its newline arrives.
 */
function emptyDataFrameStripper(): TransformStream<Uint8Array, Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';

  /** True for a line that is an empty SSE data field. */
  const isEmptyData = (line: string): boolean => {
    // Tolerate a trailing CR and the optional single space after the colon.
    const l = line.endsWith('\r') ? line.slice(0, -1) : line;
    return l === 'data:' || l === 'data: ';
  };

  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      buffer += decoder.decode(chunk, { stream: true });
      let nl: number;
      // Emit every complete line; keep the trailing partial in `buffer`.
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl); // without the '\n'
        buffer = buffer.slice(nl + 1);
        if (isEmptyData(line)) continue; // drop the heartbeat
        controller.enqueue(encoder.encode(line + '\n'));
      }
    },
    flush(controller) {
      const tail = buffer + decoder.decode();
      if (tail && !isEmptyData(tail)) controller.enqueue(encoder.encode(tail));
    },
  });
}
