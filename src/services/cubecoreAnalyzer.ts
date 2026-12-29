import { type AnalyzerClient, createAnalyzerWorker } from "@wodzik/cubecore/analyze";
import { keptClient } from "./workerRestart";

const client = keptClient<AnalyzerClient>(() => createAnalyzerWorker());
/** The scramble analyser (cubecore, in a worker — its tables build once per device, then come from IndexedDB; started anew after one that broke). */
export const cubecoreAnalyzer = (): AnalyzerClient => client.get();

const wide = keptClient<AnalyzerClient>(() => createAnalyzerWorker());
/** A second analyser for the wider searches (seconds to a minute a cross colour): one that can be stopped without the first losing what it was asked. */
export const cubecoreWideAnalyzer = (): AnalyzerClient => wide.get();
/** Stop the wider search under way (what it was asked is refused). */
export function stopWideAnalyzer(): void {
  wide.current()?.terminate();
  wide.drop();
}
