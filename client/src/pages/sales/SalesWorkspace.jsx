import { useEffect, useState } from 'react';
import { apiRequest, catalogApi } from '../../api/catalogApi.js';
import { purchasingApi } from '../../api/purchasingApi.js';
const money = (value, currency) => `${currency} ${Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4
})}`;
const blankLine = () => ({
  skuId: '',
  quantity: '1',
  unitPrice: ''
});
async function allPages(load) {
  const items = [];
  for (let page = 1; ; page++) {
    const result = await load(page);
    items.push(...result.data);
    if (!result.meta || page * 100 >= result.meta.total) return { data: items };
  }
}
export default function SalesWorkspace({
  organizationId,
  route
}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [lookups, setLookups] = useState({
    customers: [],
    locations: [],
    skus: []
  });
  const [customer, setCustomer] = useState({
    name: '',
    email: '',
    phone: '',
    address: ''
  });
  const [order, setOrder] = useState({
    customerId: '',
    locationId: '',
    currency: 'EGP',
    notes: '',
    items: [blankLine()]
  });
  const [payment, setPayment] = useState({
    direction: 'payment',
    amount: '',
    method: 'cash',
    reference: ''
  });
  const [returnItems, setReturnItems] = useState({});
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [dates, setDates] = useState({
    from: new Date().toISOString().slice(0, 7) + '-01',
    to: new Date().toISOString().slice(0, 10)
  });
  const [returnKey, setReturnKey] = useState(() => crypto.randomUUID());
  const [paymentKey, setPaymentKey] = useState(() => crypto.randomUUID());
  const call = (path, body) => apiRequest('/sales' + path, {
    organizationId,
    ...(body ? {
      method: 'POST',
      body
    } : {})
  });
  useEffect(() => {
    let active = true;
    let path = '/orders?' + new URLSearchParams({
      page,
      search
    });
    if (route === 'customers') path = '/customers?' + new URLSearchParams({
      page,
      search
    });else if (route === 'reports') path = '/reports?' + new URLSearchParams(dates);else if (route.startsWith('sales/orders/')) path = '/orders/' + route.split('/')[2];
    if (route === 'sales/new') {
      Promise.all([allPages(page => apiRequest('/sales/customers?limit=100&page=' + page, {
        organizationId
      })), allPages(page => purchasingApi.listLocations(organizationId, { page, limit: 100 })), allPages(page => catalogApi.listSkus(organizationId, {
        page,
        limit: 100,
        isActive: true
      }))]).then(([c, l, s]) => {
        if (active) {
          setLookups({
            customers: c.data,
            locations: l.data,
            skus: s.data
          });
          setData({});
        }
      }).catch(e => {
        if (active) setError(e.message);
      });
    } else apiRequest('/sales' + path, {
      organizationId
    }).then(r => {
      if (active) {
        setData(r);
        setError('');
      }
    }).catch(e => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
    };
  }, [organizationId, route, revision, page, search, dates]);
  async function run(work) {
    setBusy(true);
    setError('');
    try {
      await work();
      setRevision(v => v + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const heading = route === 'customers' ? 'Customers' : route === 'reports' ? 'Sales reports' : route === 'sales/new' ? 'New sales order' : route.startsWith('sales/orders/') ? 'Sales order' : 'Sales orders';
  const detail = data?.data;
  const field = (label, value, onChange, props = {}) => <label>{label}<input value={value} onChange={e => onChange(e.target.value)} {...props} /></label>;
  return <section>
    <div className="section-heading"><div><p className="eyebrow">Commerce workspace</p><h1>{heading}</h1></div><a className="primary-button" href="#sales/new">New sale</a></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading…</p>}
    {route === 'customers' && <form className="form-card sales-form" onSubmit={e => {
      e.preventDefault();
      run(async () => {
        await call('/customers', customer);
        setCustomer({
          name: '',
          email: '',
          phone: '',
          address: ''
        });
      });
    }}>
      <h2>Add customer</h2>{Object.keys(customer).map(key => <label key={key}>{key}<input required={key === 'name'} type={key === 'email' ? 'email' : 'text'} maxLength={key === 'name' ? 160 : key === 'phone' ? 60 : key === 'address' ? 2000 : 254} value={customer[key]} onChange={e => setCustomer({
          ...customer,
          [key]: e.target.value
        })} /></label>)}<button disabled={busy}>Save customer</button>
    </form>}
    {['sales', 'customers'].includes(route) && <>{field('Search', search, v => {
        setSearch(v);
        setPage(1);
      }, {
        type: 'search'
      })}
      <div className="table-wrap"><table><thead><tr>{(route === 'customers' ? ['Name', 'Email', 'Phone'] : ['Order', 'Customer', 'Status', 'Gross total']).map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>
        {data?.data?.map(row => route === 'customers' ? <tr key={row.id}><td>{row.name}</td><td>{row.email || '—'}</td><td>{row.phone || '—'}</td></tr> : <tr key={row.id}><td><a href={'#sales/orders/' + row.id}>{row.number}</a></td><td>{row.customer_name}</td><td>{row.status}</td><td>{money(row.gross_total, row.currency)}</td></tr>)}
      </tbody></table></div>{data?.data?.length === 0 && <p>No results yet.</p>}<div className="sales-actions"><button disabled={page === 1} onClick={() => setPage(v => v - 1)}>Previous</button><span>Page {page}</span><button disabled={!data || page * 25 >= data.meta.total} onClick={() => setPage(v => v + 1)}>Next</button></div></>}
    {route === 'sales/new' && data && <form className="form-card sales-form" onSubmit={e => {
      e.preventDefault();
      run(async () => {
        const result = await call('/orders', order);
        window.location.hash = 'sales/orders/' + result.data.id;
      });
    }}>
      <p>Create customers and stock locations before entering a sale. Draft orders do not consume stock.</p><a href="#customers">Manage customers</a>
      <label>Customer<select required value={order.customerId} onChange={e => setOrder({
          ...order,
          customerId: e.target.value
        })}><option value="">Select customer</option>{lookups.customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Stock location<select required value={order.locationId} onChange={e => setOrder({
          ...order,
          locationId: e.target.value
        })}><option value="">Select location</option>{lookups.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      {field('Currency', order.currency, v => setOrder({
        ...order,
        currency: v.toUpperCase()
      }), {
        required: true,
        pattern: '[A-Z]{3}',
        maxLength: 3
      })}
      {order.items.map((line, index) => <div className="sales-line" key={index}>
        <label>SKU<select required value={line.skuId} onChange={e => setOrder({
            ...order,
            items: order.items.map((i, n) => n === index ? {
              ...i,
              skuId: e.target.value
            } : i)
          })}><option value="">Select SKU</option>{lookups.skus.map(s => <option key={s.id} value={s.id}>{s.sku_code} · {s.product_name}</option>)}</select></label>
        {['quantity', 'unitPrice'].map(key => <label key={key}>{key === 'unitPrice' ? 'Unit price' : 'Quantity'}<input required type="number" min={key === 'quantity' ? '0.0001' : '0'} step="0.0001" value={line[key]} onChange={e => setOrder({
            ...order,
            items: order.items.map((i, n) => n === index ? {
              ...i,
              [key]: e.target.value
            } : i)
          })} /></label>)}
        <button type="button" disabled={order.items.length === 1} onClick={() => setOrder({
          ...order,
          items: order.items.filter((_, n) => n !== index)
        })}>Remove</button>
      </div>)}<button type="button" disabled={order.items.length >= 100} onClick={() => setOrder({
        ...order,
        items: [...order.items, blankLine()]
      })}>Add line</button>
      {field('Notes', order.notes, v => setOrder({
        ...order,
        notes: v
      }), {
        maxLength: 2000
      })}<button className="primary-button" disabled={busy}>Create draft order</button>
    </form>}
    {route.startsWith('sales/orders/') && detail && <>
      <p>{detail.number} · {detail.status} · {detail.customer_name} · {detail.location_name}</p>
      <div className="card-grid">{[['Gross', detail.gross_total], ['Returns', detail.returned_total], ['Net sale', detail.net_total], ['Net received', detail.paid_total], ['Balance due / credit', detail.balance_due]].map(([title, value]) => <article className="foundation-card" key={title}><h3>{title}</h3><strong>{money(value, detail.currency)}</strong></article>)}</div>
      {detail.notes && <p>{detail.notes}</p>}
      <div className="table-wrap"><table><thead><tr><th>SKU</th><th>Quantity</th><th>Unit price</th><th>Returned</th></tr></thead><tbody>{detail.items.map(i => <tr key={i.id}><td>{i.sku_code} · {i.product_name}</td><td>{i.quantity}</td><td>{money(i.unit_price, detail.currency)}</td><td>{i.returned_quantity}</td></tr>)}</tbody></table></div>
      {detail.status === 'draft' && <div className="sales-actions"><button disabled={busy} onClick={() => run(() => call('/orders/' + detail.id + '/fulfill', {}))}>Fulfill and deduct stock</button><button disabled={busy} onClick={() => run(() => call('/orders/' + detail.id + '/cancel', {}))}>Cancel draft</button></div>}
      {detail.status === 'fulfilled' && <>
        <form className="form-card sales-form" onSubmit={e => {
          e.preventDefault();
          run(async () => {
            await call('/orders/' + detail.id + '/payments', {
              ...payment,
              idempotencyKey: paymentKey
            });
            setPaymentKey(crypto.randomUUID());
            setPayment({
              ...payment,
              amount: '',
              reference: ''
            });
          });
        }}><h2>Record payment or refund</h2><p>Record money already received or refunded. This does not charge a card.</p>
          <label>Type<select value={payment.direction} onChange={e => setPayment({
              ...payment,
              direction: e.target.value
            })}><option value="payment">Payment received</option><option value="refund">Refund paid</option></select></label>
          {field('Amount', payment.amount, v => setPayment({
            ...payment,
            amount: v
          }), {
            required: true,
            type: 'number',
            min: '0.0001',
            step: '0.0001'
          })}
          <label>Method<select value={payment.method} onChange={e => setPayment({
              ...payment,
              method: e.target.value
            })}>{['cash', 'bank', 'card', 'other'].map(m => <option key={m}>{m}</option>)}</select></label>
          {field('Reference', payment.reference, v => setPayment({
            ...payment,
            reference: v
          }), {
            maxLength: 160
          })}<button disabled={busy}>Record {payment.direction}</button>
        </form>
        <form className="form-card sales-form" onSubmit={e => {
          e.preventDefault();
          run(async () => {
            const items = Object.entries(returnItems).filter(([, v]) => Number(v.quantity) > 0).map(([orderItemId, v]) => ({
              orderItemId,
              ...v
            }));
            if (!items.length) throw new Error('Enter a quantity to return.');
            await call('/orders/' + detail.id + '/returns', {
              items,
              reason,
              idempotencyKey: returnKey
            });
            setReturnKey(crypto.randomUUID());
            setReturnItems({});
            setReason('');
          });
        }}><h2>Receive a return</h2><p>Choose returned quantities and stock condition. Refunds are recorded separately.</p>
          {detail.items.filter(i => Number(i.quantity) > Number(i.returned_quantity)).map(i => <div className="sales-line" key={i.id}><label>{i.sku_code}<input aria-label={'Return quantity ' + i.sku_code} type="number" min="0" max={Number(i.quantity) - Number(i.returned_quantity)} step="0.0001" value={returnItems[i.id]?.quantity || ''} onChange={e => setReturnItems({
                ...returnItems,
                [i.id]: {
                  stockBucket: 'available',
                  ...returnItems[i.id],
                  quantity: e.target.value
                }
              })} /></label><label>Condition<select value={returnItems[i.id]?.stockBucket || 'available'} onChange={e => setReturnItems({
                ...returnItems,
                [i.id]: {
                  quantity: '',
                  ...returnItems[i.id],
                  stockBucket: e.target.value
                }
              })}>{['available', 'quarantine', 'damaged'].map(b => <option key={b}>{b}</option>)}</select></label></div>)}
          {field('Reason', reason, setReason, {
            required: true,
            maxLength: 500
          })}<button disabled={busy}>Receive return</button>
        </form>
      </>}
      <h2>Payment history</h2>{detail.payments.length === 0 ? <p>No payments recorded.</p> : <ul>{detail.payments.map(p => <li key={p.id}>{new Date(p.created_at).toLocaleString()} · {p.direction} · {money(p.amount, detail.currency)} · {p.method} {p.reference}</li>)}</ul>}
      <h2>Return history</h2>{detail.returns.length === 0 ? <p>No returns received.</p> : <ul>{detail.returns.map(r => <li key={r.id}>{new Date(r.created_at).toLocaleString()} · {r.reason}<ul>{r.items.map(i => <li key={i.id}>{detail.items.find(line => line.id === i.order_item_id)?.sku_code} · {i.quantity} · {i.stock_bucket}</li>)}</ul></li>)}</ul>}
    </>}
    {route === 'reports' && <><div className="sales-actions">{Object.keys(dates).map(key => <label key={key}>{key}<input type="date" required value={dates[key]} onChange={e => {
            if (e.target.value) setDates({
              ...dates,
              [key]: e.target.value
            });
          }} /></label>)}<button onClick={() => window.print()}>Print report</button></div><p>Activity uses the selected inclusive dates in the database timezone. Receivables show current balances. Currencies are reported separately.</p>{detail && <>{[['Sales', detail.sales], ['Returns received', detail.returns], ['Cash activity', detail.payments], ['Current receivables (negative means customer credit)', detail.receivables], ['Top products (gross sales)', detail.topProducts]].map(([title, rows]) => <article key={title}><h2>{title}</h2>{rows.length === 0 ? <p>No activity.</p> : <div className="table-wrap"><table><thead><tr>{Object.keys(rows[0]).map(k => <th key={k}>{k.replaceAll('_', ' ')}</th>)}</tr></thead><tbody>{rows.map((r, n) => <tr key={n}>{Object.entries(r).map(([k, v]) => <td key={k}>{v ?? '0'}</td>)}</tr>)}</tbody></table></div>}</article>)}</>}</>}
  </section>;
}
