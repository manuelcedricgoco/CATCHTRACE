import { Redirect } from 'expo-router';
import { Info } from 'lucide-react-native';
import { View } from 'react-native';
import type { RiskStatus, Settings } from '@/core/api';
import { can } from '@/core/permissions';
import { useServices, useUser } from '@/state/app';
import { useForm, useRemote } from '@/state/hooks';
import { Button } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { Choice, FormError, FormRow, NumberField, parseNumber, TextField } from '@/ui/Field';
import { ErrorState, Notice, Page, Panel, Skeleton } from '@/ui/Page';
import { space } from '@/ui/theme';

export default function SettingsScreen() {
  const { role } = useUser();
  const { api } = useServices();
  const { data, error, offline, reload } = useRemote(async () => ({ settings: await api.settings(), risk: await api.riskStatus() }));
  if (!can(role, 'settings.manage')) return <Redirect href="/" />;
  return (
    <Page narrow title="Settings" subtitle="These apply to everyone.">
      {data ? <SettingsForm settings={data.settings} risk={data.risk} /> : <Panel flush>{error ? <ErrorState offline={offline} message={offline ? 'Settings are stored on the server.' : error} onRetry={reload} /> : <Skeleton rows={6} />}</Panel>}
    </Page>
  );
}

function SettingsForm({ settings, risk }: { settings: Settings; risk: RiskStatus }) {
  const { api } = useServices();
  const { toast } = useFeedback();
  const between = (text: string, low: number, high: number) => {
    const n = parseNumber(text);
    return n === null || n < low || n > high ? `Enter ${low} to ${high}.` : undefined;
  };
  const form = useForm({
    organization_name: settings.organization_name, organization_address: settings.organization_address ?? '', risk_engine: settings.risk_engine as 'rule_based' | 'machine_learning',
    risk_moderate_from: String(settings.risk_moderate_from), risk_high_from: String(settings.risk_high_from), default_ice_shelf_life_days: String(settings.default_ice_shelf_life_days), reading_valid_hours: String(settings.reading_valid_hours),
  }, (v) => ({
    organization_name: v.organization_name.trim() ? undefined : 'Enter the name.',
    risk_moderate_from: between(v.risk_moderate_from, 5, 90),
    risk_high_from: between(v.risk_high_from, 10, 100) ?? ((parseNumber(v.risk_high_from) ?? 0) <= (parseNumber(v.risk_moderate_from) ?? 0) ? 'High risk must start above moderate risk.' : undefined),
    default_ice_shelf_life_days: between(v.default_ice_shelf_life_days, 1, 40),
    reading_valid_hours: between(v.reading_valid_hours, 1, 48),
  }));
  const { values: v, errors: e, set } = form;
  const save = () => form.submit(async (values) => {
    await api.saveSettings({
      organization_name: values.organization_name.trim(), organization_address: values.organization_address.trim() || null, risk_engine: values.risk_engine,
      risk_moderate_from: parseNumber(values.risk_moderate_from)!, risk_high_from: parseNumber(values.risk_high_from)!, default_ice_shelf_life_days: parseNumber(values.default_ice_shelf_life_days)!, reading_valid_hours: parseNumber(values.reading_valid_hours)!,
    });
    toast('success', 'Settings saved', 'New assessments use them.');
  });
  return (
    <>
      <FormError message={e.form} />
      <Panel title="Organization">
        <FormRow>
          <TextField label="Name" required value={v.organization_name} onChange={(x) => set('organization_name', x)} error={e.organization_name} hint="Shown on reports." maxLength={120} />
          <TextField label="Address" value={v.organization_address} onChange={(x) => set('organization_address', x)} error={e.organization_address} maxLength={200} />
        </FormRow>
      </Panel>
      <Panel title="Risk assessment">
        <View style={{ gap: 18 }}>
          <Choice label="Method" options={[{ value: 'rule_based', label: 'Rule-based' }, { value: 'machine_learning', label: 'Machine learning' }]} value={v.risk_engine} onChange={(x) => set('risk_engine', x)} error={e.risk_engine} />
          {v.risk_engine === 'machine_learning' && !risk.model.ready ? <Notice icon={Info} tone="warning">{`No trained model is available. ${risk.model.reason ?? ''} Until there is one, assessments keep using the rules and say so.`}</Notice> : null}
          <FormRow>
            <NumberField label="Moderate risk from" required unit="points" value={v.risk_moderate_from} onChange={(x) => { set('risk_moderate_from', x); set('risk_high_from', v.risk_high_from); }} error={e.risk_moderate_from} />
            <NumberField label="High risk from" required unit="points" value={v.risk_high_from} onChange={(x) => set('risk_high_from', x)} error={e.risk_high_from} />
          </FormRow>
          <FormRow>
            <NumberField label="Default shelf life on ice" required unit="days" value={v.default_ice_shelf_life_days} onChange={(x) => set('default_ice_shelf_life_days', x)} error={e.default_ice_shelf_life_days} hint="Used for species without their own value." />
            <NumberField label="A reading counts for" required unit="hours" value={v.reading_valid_hours} onChange={(x) => set('reading_valid_hours', x)} error={e.reading_valid_hours} hint="After this, the temperature is treated as unknown." />
          </FormRow>
        </View>
      </Panel>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm }}><Button label="Save settings" busy={form.busy} disabled={!form.dirty} onPress={save} /></View>
    </>
  );
}
