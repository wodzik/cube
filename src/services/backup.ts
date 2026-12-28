/**
 * The backup of everything the app keeps (Settings → Backup): what's in localStorage, the solves
 * and their gyro tracks from IndexedDB (ADR 8), as one file — and that file back in, in the one
 * order that leaves nothing half-restored.
 */
import { GYRO_TRACKS_ENTRY, type BackupFile, exportBackup, gyroTracksOf, importBackup, splitSolves } from "./storageKeys";
import { gyroTracksBackupEntry, importGyroTracks, importSolvesToIndexedDb, pruneGyroTracks, solveStorageMode, solvesBackupEntry } from "./solveStore";
import { migrateAlgorithmStorage, resetAlgorithmStorageMigration } from "./algGroupRegistry";

/** Everything kept, as the backup file's content. */
export async function backupOfEverything(): Promise<BackupFile> {
  const backup = exportBackup();
  // Solves in IndexedDB (ADR 8): the backup carries them under nact_solves_v2, as before — old builds import it too.
  const solves = solvesBackupEntry();
  if (solves !== null) {
    backup.entries.nact_solves_v2 = solves;
    delete backup.entries.nact_solves;
  }
  // Their gyro tracks (GLOSSARY), for the replays — an entry old builds leave out.
  const tracks = await gyroTracksBackupEntry().catch(() => null);
  if (tracks !== null) backup.entries[GYRO_TRACKS_ENTRY] = tracks;
  return backup;
}

/**
 * A backup file's content (parsed) replaces what's kept. Rejects, with the solves and settings as
 * they were, if it isn't a backup or doesn't fit. Its gyro tracks are the one part that can be
 * left out: when they can't be read or stored (logged), those of solves it doesn't carry, and always with the solves in localStorage, which
 * keeps none. The algorithm migration comes last, once nothing can be undone any more.
 */
export async function restoreBackup(data: unknown): Promise<void> {
  if (solveStorageMode() === "idb") {
    // Solves in IndexedDB (ADR 8): its solves (if any) go straight there — bigger than localStorage would hold — the rest as before.
    // All or nothing: if the rest fails (quota, a bad file), the solves go back as they were.
    const { solves, rest } = splitSolves(data);
    const undo = solves.v2 !== undefined || solves.old !== undefined ? await importSolvesToIndexedDb(solves.v2, solves.old) : null;
    try {
      importBackup(rest);
    } catch (err) {
      await undo?.();
      throw err;
    }
    // Gyro tracks (not a localStorage key: importBackup leaves them out).
    const tracks = gyroTracksOf(data);
    if (tracks) await importGyroTracks(tracks).catch((err) => console.error("act: the backup's gyro tracks couldn't be imported", err));
    // The replaced solves' tracks go (once the import can't be undone any more).
    if (undo) await pruneGyroTracks().catch((err) => console.error("act: old gyro tracks couldn't be removed", err));
  } else importBackup(data);
  // A backup from before built-in sets became read-only: move it to the current storage.
  resetAlgorithmStorageMigration();
  migrateAlgorithmStorage();
}
