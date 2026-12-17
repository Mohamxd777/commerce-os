-- Local sales MVP. Operational money is kept separately from accounting.
INSERT INTO permissions(code, description) VALUES
 ('sales.read','View sales and reports'), ('sales.manage','Manage customers, sales, returns and payments')
ON CONFLICT DO NOTHING;
INSERT INTO role_permissions(role_id, permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.organization_id IS NULL AND r.slug IN ('owner','administrator')
AND p.code IN ('sales.read','sales.manage') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions(role_id, permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.organization_id IS NULL AND r.slug='member' AND p.code='sales.read' ON CONFLICT DO NOTHING;

CREATE TABLE customers (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id),
 name VARCHAR(160) NOT NULL, email VARCHAR(254), phone VARCHAR(60), address TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(id,organization_id)
);
CREATE TABLE sales_orders (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL REFERENCES organizations(id),
 customer_id UUID NOT NULL, location_id UUID NOT NULL,
 number VARCHAR(60) NOT NULL, currency VARCHAR(3) NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','fulfilled','cancelled')),
 notes TEXT, created_by UUID NOT NULL REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 fulfilled_at TIMESTAMPTZ, UNIQUE(id,organization_id), UNIQUE(organization_id,number),
 FOREIGN KEY(customer_id,organization_id) REFERENCES customers(id,organization_id),
 FOREIGN KEY(location_id,organization_id) REFERENCES locations(id,organization_id)
);
CREATE TABLE sales_order_items (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL,
 order_id UUID NOT NULL, sku_id UUID NOT NULL, quantity NUMERIC(19,4) NOT NULL CHECK(quantity>0),
 unit_price NUMERIC(19,4) NOT NULL CHECK(unit_price>=0), UNIQUE(id,organization_id),
 UNIQUE(order_id,sku_id), FOREIGN KEY(order_id,organization_id) REFERENCES sales_orders(id,organization_id),
 FOREIGN KEY(sku_id,organization_id) REFERENCES skus(id,organization_id)
);
CREATE TABLE sales_returns (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL, order_id UUID NOT NULL,
 idempotency_key UUID NOT NULL, reason VARCHAR(500) NOT NULL,
 created_by UUID NOT NULL REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(id,organization_id), UNIQUE(organization_id,idempotency_key),
 FOREIGN KEY(order_id,organization_id) REFERENCES sales_orders(id,organization_id)
);
CREATE TABLE sales_return_items (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL, return_id UUID NOT NULL,
 order_item_id UUID NOT NULL, quantity NUMERIC(19,4) NOT NULL CHECK(quantity>0),
 stock_bucket VARCHAR(20) NOT NULL CHECK(stock_bucket IN ('available','quarantine','damaged')),
 UNIQUE(return_id,order_item_id),
 FOREIGN KEY(return_id,organization_id) REFERENCES sales_returns(id,organization_id),
 FOREIGN KEY(order_item_id,organization_id) REFERENCES sales_order_items(id,organization_id)
);
CREATE TABLE sales_payments (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL, order_id UUID NOT NULL,
 idempotency_key UUID NOT NULL, direction VARCHAR(10) NOT NULL CHECK(direction IN ('payment','refund')),
 amount NUMERIC(19,4) NOT NULL CHECK(amount>0), method VARCHAR(20) NOT NULL CHECK(method IN ('cash','bank','card','other')),
 reference VARCHAR(160), created_by UUID NOT NULL REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(organization_id,idempotency_key),
 FOREIGN KEY(order_id,organization_id) REFERENCES sales_orders(id,organization_id)
);
CREATE INDEX sales_orders_org_created ON sales_orders(organization_id,created_at DESC);
CREATE INDEX sales_returns_order ON sales_returns(organization_id,order_id);
CREATE INDEX sales_payments_order ON sales_payments(organization_id,order_id);
