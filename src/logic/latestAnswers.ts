/**
 * Answers that take a while (an analysis in a worker), one question at a time for each of a few
 * subjects (the Analyze page: its methods): the latest question asked of a subject wins — an
 * answer to an older one is dropped — and asking what was last asked again does nothing, unless
 * it failed. What is known is one object, replaced on every change (`onChange`).
 */
export interface Answers<R> {
  /** Each subject's answer; null: none yet (asked and still out, failed, or never asked). */
  results: { [K in keyof R]: R[K] | null };
  /** The question each subject was last asked — kept when it failed (what is shown is still for it). */
  asked: Partial<Record<keyof R, string>>;
  /** The subjects whose answer is out, the latest asked last. */
  busy: (keyof R)[];
  /** Why a subject's last question failed. */
  failed: Partial<Record<keyof R, string>>;
}

export interface LatestAnswers<R> {
  readonly now: Answers<R>;
  /**
   * Ask `question` of a subject, unless that is what it was last asked (and it didn't fail): its
   * answer is `job`'s. `label` starts the message should it fail. True: asked — what was known of
   * the subject is gone.
   */
  ask<K extends keyof R>(subject: K, question: string, job: () => Promise<R[K]>, label: string): boolean;
}

export function latestAnswers<R>(none: { [K in keyof R]: null }, onChange: (now: Answers<R>) => void): LatestAnswers<R> {
  let now: Answers<R> = { results: { ...none }, asked: {}, busy: [], failed: {} };
  /** As `asked`, but forgotten when the question failed: asking it again asks again. */
  const last: Partial<Record<keyof R, string>> = {};
  const set = (next: Answers<R>) => onChange((now = next));
  const without = <K extends keyof R>(subject: K) => now.busy.filter((x) => x !== subject);
  return {
    get now() {
      return now;
    },
    ask(subject, question, job, label) {
      if (last[subject] === question) return false;
      last[subject] = question;
      const current = () => last[subject] === question;
      set({
        results: { ...now.results, [subject]: null },
        asked: { ...now.asked, [subject]: question },
        busy: [...without(subject), subject],
        failed: { ...now.failed, [subject]: undefined },
      });
      job().then(
        (answer) => {
          if (current()) set({ ...now, results: { ...now.results, [subject]: answer }, busy: without(subject) });
        },
        (e: unknown) => {
          if (!current()) return;
          last[subject] = undefined;
          set({ ...now, failed: { ...now.failed, [subject]: `${label}: ${e instanceof Error ? e.message : String(e)}` }, busy: without(subject) });
        },
      );
      return true;
    },
  };
}
