import cron from 'node-cron';
import { getSupabaseAdmin } from '../lib/supabaseAdmin.js';
// Snapshot generator captured daily alongside overdue action sync
import { captureAllHealthSnapshots } from '../routes/executive.js';

// Marks Pending Decision / In Review leadership actions as Overdue once due_date < today (Africa/Lagos)
export async function syncOverdueLeadershipActions(): Promise<number> {
  const supabase = getSupabaseAdmin();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(
    new Date()
  );

  const { data, error } = await supabase
    .from('leadership_actions')
    .update({ status: 'Overdue' })
    .in('status', ['Pending Decision', 'In Review'])
    .lt('due_date', today)
    .select('id');

  if (error) {
    throw new Error(`Failed syncing overdue leadership actions: ${error.message}`);
  }

  return data?.length ?? 0;
}

// Registers the daily scheduled job when ENABLE_OVERDUE_CRON=true
export function startOverdueActionsCron(): void {
  if (process.env.ENABLE_OVERDUE_CRON !== 'true') {
    return;
  }

  // Runs daily at 01:00 WAT (Africa/Lagos)
  cron.schedule(
    '0 1 * * *',
    async () => {
      try {
        const updatedCount = await syncOverdueLeadershipActions();
        const snapshotCount = await captureAllHealthSnapshots();
        console.log(
          `[cron] Overdue actions synced: ${updatedCount}; Health snapshots captured: ${snapshotCount}.`
        );
      } catch (err) {
        console.error('[cron] Error running daily portfolio sync:', err);
      }
    },
    { timezone: 'Africa/Lagos' }
  );
}
