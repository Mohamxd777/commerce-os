import { useEffect, useState } from 'react';
import { purchasingApi } from '../../api/purchasingApi.js';
export default function LocationsPage({
  organizationId
}) {
  const [locations, setLocations] = useState([]);
  const [form, setForm] = useState({
    name: '',
    code: '',
    locationType: 'warehouse',
    countryCode: 'EG',
    timezone: 'Africa/Cairo'
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    purchasingApi.listLocations(organizationId).then(r => {
      if (active) setLocations(r.data);
    }).catch(e => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
    };
  }, [organizationId]);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await purchasingApi.createLocation(organizationId, form);
      setLocations((await purchasingApi.listLocations(organizationId)).data);
      setForm({
        ...form,
        name: '',
        code: ''
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return <section><h1>Locations</h1><p>Create the warehouses and stores used for purchasing, stock, and sales.</p>{error && <p role="alert" className="form-error">{error}</p>}<form className="sales-form" onSubmit={submit}><h2>Add location</h2>{['name', 'code', 'countryCode', 'timezone'].map(k => <label key={k}>{{
          name: 'Name',
          code: 'Code',
          countryCode: 'Country code',
          timezone: 'Timezone'
        }[k]}<input required value={form[k]} maxLength={k === 'code' ? 40 : k === 'countryCode' ? 2 : 140} onChange={e => setForm({
          ...form,
          [k]: e.target.value
        })} /></label>)}<label>Type<select value={form.locationType} onChange={e => setForm({
          ...form,
          locationType: e.target.value
        })}>{['warehouse', 'store', 'office', 'supplier', 'other'].map(t => <option key={t}>{t}</option>)}</select></label><button disabled={busy}>Create location</button></form><div className="table-wrap"><table><thead><tr><th>Name</th><th>Code</th><th>Type</th><th>Status</th></tr></thead><tbody>{locations.map(l => <tr key={l.id}><td>{l.name}</td><td>{l.code}</td><td>{l.location_type}</td><td>{l.status}</td></tr>)}</tbody></table></div>{!locations.length && <p>No active locations yet.</p>}</section>;
}
