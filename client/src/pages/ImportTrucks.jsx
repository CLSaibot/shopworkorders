// One-time import of the truck fleet and their repair tickets (Dec 2026).
import { useState } from 'react';
import { Box, Card, Button, Typography, Alert } from '@mui/material';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import data from './truckImportData.json';

export default function ImportTrucks() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const run = async () => {
    setBusy(true); setError(null); setResult(null);
    try {
      const { data: existing, error: e1 } = await supabase.from('equipment').select('id, asset_number, serial');
      if (e1) throw e1;
      const byAsset = new Map(existing.map((r) => [r.asset_number, r]));
      const bySerial = new Map(existing.filter((r) => r.serial).map((r) => [r.serial.toUpperCase(), r]));
      let created = 0, updated = 0;
      const idByAsset = {};
      for (const t of data.trucks) {
        const match = (t.serial && bySerial.get(t.serial.toUpperCase())) || byAsset.get(t.asset_number);
        if (match) {
          const { error } = await supabase.from('equipment').update(t).eq('id', match.id);
          if (error) throw error;
          idByAsset[t.asset_number] = match.id; updated++;
        } else {
          const { data: row, error } = await supabase.from('equipment').insert(t).select('id').single();
          if (error) throw error;
          idByAsset[t.asset_number] = row.id; created++;
        }
      }
      const ids = Object.values(idByAsset);
      const { data: openWos, error: e2 } = await supabase.from('work_orders')
        .select('equipment_id, title, status').in('equipment_id', ids);
      if (e2) throw e2;
      const have = new Set(openWos.filter((w) => w.status !== 'cancelled').map((w) => `${w.equipment_id}|${w.title}`));
      let woCreated = 0, woSkipped = 0;
      for (const w of data.work_orders) {
        const equipment_id = idByAsset[w.asset_number];
        if (have.has(`${equipment_id}|${w.title}`)) { woSkipped++; continue; }
        const { error } = await supabase.from('work_orders').insert({
          equipment_id, title: w.title, description: w.description, priority: 'normal',
          status: 'submitted', reported_by: user.id,
        });
        if (error) throw error;
        woCreated++;
      }
      setResult(`IMPORT COMPLETE: trucks created ${created}, trucks updated ${updated}, work orders created ${woCreated}, work orders skipped (already existed) ${woSkipped}.`);
    } catch (e) {
      setError(`IMPORT FAILED: ${e.message || e}`);
    } finally { setBusy(false); }
  };

  return (
    <Box p={3} maxWidth={640}>
      <Card sx={{ p: 3 }}>
        <Typography variant="h5" gutterBottom>Import truck fleet</Typography>
        <Typography gutterBottom>
          {data.trucks.length} trucks and {data.work_orders.length} repair work orders. Safe to run more than once.
        </Typography>
        <Button variant="contained" disabled={busy} onClick={run} sx={{ mt: 2 }}>
          {busy ? 'Importing…' : 'Run import'}
        </Button>
        {result && <Alert severity="success" sx={{ mt: 2 }}>{result}</Alert>}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </Card>
    </Box>
  );
}
