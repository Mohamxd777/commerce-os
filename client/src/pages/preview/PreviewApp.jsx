import { useEffect, useState } from 'react';
import AppLayout from '../../components/layout/AppLayout.jsx';

const previews = {
  products: { title: 'Products', columns: ['Product', 'Category', 'Variant', 'Status'], rows: [['Wireless keyboard', 'Accessories', 'Graphite / English', 'Active'], ['USB-C desktop hub', 'Accessories', 'Space grey / 7 ports', 'Active'], ['Laptop stand', 'Workspace', 'Aluminium / adjustable', 'Draft']] },
  brands: { title: 'Brands', columns: ['Brand', 'Products', 'Status'], rows: [['Northline', '12', 'Active'], ['Forma', '8', 'Active']] },
  categories: { title: 'Categories', columns: ['Category', 'Parent', 'Status'], rows: [['Accessories', '—', 'Active'], ['Workspace', '—', 'Active'], ['Keyboards', 'Accessories', 'Active']] },
  skus: { title: 'SKUs', columns: ['SKU', 'Product', 'Variant', 'Status'], rows: [['KEY-GR-EN', 'Wireless keyboard', 'Graphite / English', 'Active'], ['HUB-SG-7', 'USB-C desktop hub', 'Space grey / 7 ports', 'Active']] },
  customers: { title: 'Customers', columns: ['Name', 'Email', 'Phone'], rows: [['Sample retail customer', 'buyer@example.com', '—'], ['Sample business customer', 'office@example.com', '—']] },
  sales: { title: 'Sales orders', columns: ['Order', 'Customer', 'Status', 'Total'], rows: [['SO-DEMO-001', 'Sample retail customer', 'Fulfilled', 'EGP 2,400.00'], ['SO-DEMO-002', 'Sample business customer', 'Draft', 'EGP 7,500.00']] },
  reports: { title: 'Sales reports', columns: ['Currency', 'Gross sales', 'Returns', 'Net received', 'Balance due'], rows: [['EGP', '24,800.00', '1,200.00', '21,600.00', '2,000.00']] },
  locations: { title: 'Locations', columns: ['Name', 'Code', 'Type', 'Status'], rows: [['Main warehouse', 'WH-01', 'Warehouse', 'Active'], ['Retail showroom', 'ST-01', 'Store', 'Active']] },
  suppliers: { title: 'Suppliers', columns: ['Supplier', 'Currency', 'Lead time', 'Status'], rows: [['Sample accessories supplier', 'EGP', '7 days', 'Active'], ['Sample import partner', 'USD', '21 days', 'Active']] },
  purchasing: { title: 'Purchasing summary', columns: ['Order', 'Supplier', 'Status', 'Total'], rows: [['PO-DEMO-001', 'Sample accessories supplier', 'Partially received', 'EGP 18,000.00'], ['PO-DEMO-002', 'Sample import partner', 'Draft', 'USD 640.00']] },
  'purchase-orders': { title: 'Purchase orders', columns: ['Order', 'Supplier', 'Status', 'Total'], rows: [['PO-DEMO-001', 'Sample accessories supplier', 'Partially received', 'EGP 18,000.00'], ['PO-DEMO-002', 'Sample import partner', 'Draft', 'USD 640.00']] },
  'goods-receipts': { title: 'Goods receipts', columns: ['Receipt', 'Order', 'Accepted', 'Rejected', 'Inventory'], rows: [['GR-DEMO-001', 'PO-DEMO-001', '24', '1', 'Posted']] },
  inventory: { title: 'Inventory overview', columns: ['SKU', 'Location', 'Available', 'Reserved', 'Quarantine'], rows: [['KEY-GR-EN', 'Main warehouse', '48', '6', '2'], ['HUB-SG-7', 'Main warehouse', '18', '2', '0'], ['KEY-GR-EN', 'Retail showroom', '12', '0', '0']] },
  'inventory/stock': { title: 'Stock balances', columns: ['SKU', 'Location', 'Available', 'Reserved', 'Damaged'], rows: [['KEY-GR-EN', 'Main warehouse', '48', '6', '1'], ['HUB-SG-7', 'Main warehouse', '18', '2', '0']] },
  'inventory/movements': { title: 'Inventory movements', columns: ['Type', 'SKU', 'Location', 'Quantity'], rows: [['PURCHASE_RECEIPT', 'KEY-GR-EN', 'Main warehouse', '+24'], ['SALE', 'KEY-GR-EN', 'Main warehouse', '−2'], ['SALE_RETURN', 'KEY-GR-EN', 'Main warehouse', '+1']] },
  'inventory/transfers': { title: 'Transfers', columns: ['Transfer', 'From', 'To', 'Status'], rows: [['TR-DEMO-001', 'Main warehouse', 'Retail showroom', 'Received']] },
  'inventory/reorder-rules': { title: 'Reorder rules', columns: ['SKU', 'Location', 'Reorder point', 'Target'], rows: [['KEY-GR-EN', 'Main warehouse', '20', '80'], ['HUB-SG-7', 'Main warehouse', '10', '40']] },
  research: { title: 'Product research', columns: ['Candidate', 'Stage', 'Supplier quote', 'Planned price'], rows: [['Compact mechanical keyboard', 'Sample testing', 'EGP 850.00', 'EGP 1,450.00'], ['Foldable laptop stand', 'Market research', 'EGP 240.00', 'EGP 495.00'], ['USB-C monitor dock', 'Needs research', 'EGP 1,100.00', '—']] },
  'research/comparison': { title: 'Candidate comparison', columns: ['Candidate', 'Supplier quote', 'Planned price', 'Decision'], rows: [['Compact mechanical keyboard', 'EGP 850.00', 'EGP 1,450.00', 'Evaluate sample'], ['Foldable laptop stand', 'EGP 240.00', 'EGP 495.00', 'Gather evidence']] },
  'research/settings': { title: 'Launch settings', columns: ['Setting', 'Sample value'], rows: [['Base currency', 'EGP'], ['Launch budget', 'EGP 50,000.00'], ['Research workflow', 'Evidence → samples → economics → decision']] },
};
const destinations = [['Product research', 'Explore candidates and sourcing decisions.', 'research'], ['Catalog', 'Organize products, variants, and SKU identities.', 'products'], ['Purchasing', 'Review suppliers, orders, and receiving.', 'purchasing'], ['Inventory', 'Follow stock balances and ledger movements.', 'inventory'], ['Sales', 'Review customer orders and fulfillment.', 'sales'], ['Reports', 'See sales, returns, and payment summaries.', 'reports']];

export default function PreviewApp() {
  const [route, setRoute] = useState(() => window.location.hash.slice(1) || 'overview');
  useEffect(() => {
    const update = () => setRoute(window.location.hash.slice(1) || 'overview');
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  const preview = previews[route] || previews[route.split('/')[0]];
  return <AppLayout activeRoute={route} userName="Preview visitor" organizationName="Sample workspace">
    <aside className="preview-notice" role="note"><strong>Frontend preview</strong><span>Sample data · read-only. Sign-in and live business operations will be available when the backend is connected.</span></aside>
    {route === 'overview' ? <>
      <section className="welcome-panel catalog-welcome"><p className="eyebrow">Commerce OS / Workspace preview</p><h1>From product research to your next sale.</h1><p className="lead">Explore a connected workspace for sourcing, purchasing, inventory, customer sales, and reporting.</p><a className="hero-button" href="#research">Explore the workspace</a></section>
      <div className="section-heading"><div><p className="eyebrow">Your operations</p><h2>One connected workflow</h2></div><span className="status-badge">Sample workspace</span></div>
      <div className="card-grid">{destinations.map(([title, description, href]) => <a className="foundation-card preview-card" key={href} href={'#' + href}><span className="card-marker"/><h3>{title} <span aria-hidden="true">↗</span></h3><p>{description}</p></a>)}</div>
    </> : <section><div className="catalog-page-header"><div><p className="eyebrow">Sample workspace</p><h1>{preview?.title || 'Workspace preview'}</h1><p>Illustrative records to explore the interface. These are not live business figures.</p></div><a className="secondary-button" href="#overview">Back to overview</a></div>
      {preview && <div className="table-wrap"><table><thead><tr>{preview.columns.map(c => <th key={c}>{c}</th>)}</tr></thead><tbody>{preview.rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column}>{value}</td>)}</tr>)}</tbody></table></div>}
      <p className="preview-footnote">Creating or changing records requires the connected application. This preview does not collect credentials or save business data.</p>
    </section>}
  </AppLayout>;
}
