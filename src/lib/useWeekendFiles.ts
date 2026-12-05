import { useCallback, useEffect, useState } from 'react';
import * as db from './db';
import { WeekendSummary, parseWeekendFile } from './weekendData';

export interface WeekendFile {
  weekendId: string;
  fileName: string;
  url?: string;              // original file in storage, for "הורד"
  data: WeekendSummary;
  uploadedBy?: string;
  uploadedAt: string;
}

const LOCAL_KEY = 'vonomap.weekendFiles';
function readLocal(): Record<string, WeekendFile> {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}'); } catch { return {}; }
}
function writeLocal(v: Record<string, WeekendFile>) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(v)); } catch { /* storage blocked */ }
}

/**
 * Weekend data files, keyed by weekend id. Stored in Supabase (weekend_files) once setup_weekend.sql has run;
 * until then they are kept in this browser only, and `shared` is false.
 */
export function useWeekendFiles(enabled: boolean, userEmail: string | null) {
  const [files, setFiles] = useState<Record<string, WeekendFile>>({});
  const [shared, setShared] = useState(false);
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) { setFiles(readLocal()); setReady(true); return; }
    const schema = await db.probeSchema().catch(() => ({ extra: false, weekendFiles: false }));
    setShared(schema.weekendFiles);
    if (!schema.weekendFiles) { setFiles(readLocal()); setReady(true); return; }
    try {
      const rows = await db.loadWeekendFiles();
      const urls = await Promise.all(rows.map(r => (r.file_path ? db.fileUrl(r.file_path) : Promise.resolve(undefined))));
      setFiles(Object.fromEntries(rows.map((r, i) => [r.weekend_id, {
        weekendId: r.weekend_id, fileName: r.file_name, url: urls[i],
        data: r.data as WeekendSummary, uploadedBy: r.uploaded_by ?? undefined, uploadedAt: r.uploaded_at,
      }])));
    } catch { setFiles(readLocal()); }
    setReady(true);
    // the signed-in user decides what the database returns
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, userEmail]);

  useEffect(() => { reload(); }, [reload]);

  /** Parses the file and stores it for the weekend. Throws a Hebrew message when the file cannot be read or saved. */
  const upload = useCallback(async (weekendId: string, file: File): Promise<WeekendFile> => {
    const data = await parseWeekendFile(file);
    if (shared) {
      let path: string | null = null, url: string | undefined;
      try { ({ path, url } = await db.uploadFile(`weekend/${weekendId}`, file)); } catch { /* keep the parsed data even if the original cannot be stored */ }
      const row = await db.saveWeekendFile({ weekend_id: weekendId, file_name: file.name, file_path: path, data, uploaded_by: userEmail });
      const wf: WeekendFile = { weekendId, fileName: file.name, url, data, uploadedBy: userEmail ?? undefined, uploadedAt: row.uploaded_at };
      setFiles(f => ({ ...f, [weekendId]: wf }));
      return wf;
    }
    const wf: WeekendFile = { weekendId, fileName: file.name, data, uploadedBy: userEmail ?? undefined, uploadedAt: new Date().toISOString() };
    setFiles(f => { const next = { ...f, [weekendId]: wf }; writeLocal(next); return next; });
    return wf;
  }, [shared, userEmail]);

  const remove = useCallback(async (weekendId: string) => {
    if (shared) await db.deleteWeekendFile(weekendId);
    setFiles(f => { const next = { ...f }; delete next[weekendId]; if (!shared) writeLocal(next); return next; });
  }, [shared]);

  return { files, shared, ready, upload, remove, reload };
}
