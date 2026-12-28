import { type AnalyzerClient, createAnalyzerWorker } from "@wodzik/cubecore/analyze";

let client: AnalyzerClient | null = null;
/** The scramble analyser (cubecore, in a worker — its tables build once per device, then come from IndexedDB). */
export function cubecoreAnalyzer(): AnalyzerClient {
  client ??= createAnalyzerWorker();
  return client;
}

let wide: AnalyzerClient | null = null;
/** A second analyser for the wider searches (seconds to a minute a cross colour): one that can be stopped without the first losing what it was asked. */
export function cubecoreWideAnalyzer(): AnalyzerClient {
  wide ??= createAnalyzerWorker();
  return wide;
}
/** Stop the wider search under way (what it was asked is refused). */
export function stopWideAnalyzer(): void {
  wide?.terminate();
  wide = null;
}
