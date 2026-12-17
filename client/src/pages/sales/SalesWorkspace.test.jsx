import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SalesWorkspace from './SalesWorkspace.jsx';
import { apiRequest, catalogApi } from '../../api/catalogApi.js';
import { purchasingApi } from '../../api/purchasingApi.js';
vi.mock('../../api/catalogApi.js', () => ({
  apiRequest: vi.fn(),
  catalogApi: {
    listSkus: vi.fn()
  }
}));
vi.mock('../../api/purchasingApi.js', () => ({
  purchasingApi: {
    listLocations: vi.fn()
  }
}));
beforeEach(() => {
  vi.clearAllMocks();
  window.location.hash = '';
});
describe('Sales workspace', () => {
  it('submits reviewed sales lines as decimal strings', async () => {
    apiRequest.mockImplementation(path => Promise.resolve(path.startsWith('/sales/customers') ? {
      data: [{
        id: 'customer',
        name: 'Buyer'
      }]
    } : {
      data: {
        id: 'order'
      }
    }));
    catalogApi.listSkus.mockResolvedValue({
      data: [{
        id: 'sku',
        sku_code: 'ITEM',
        product_name: 'Product'
      }]
    });
    purchasingApi.listLocations.mockResolvedValue({
      data: [{
        id: 'location',
        name: 'Warehouse'
      }]
    });
    render(<SalesWorkspace organizationId="org" route="sales/new" />);
    await screen.findByLabelText('Customer');
    fireEvent.change(screen.getByLabelText('Customer'), {
      target: {
        value: 'customer'
      }
    });
    fireEvent.change(screen.getByLabelText('Stock location'), {
      target: {
        value: 'location'
      }
    });
    fireEvent.change(screen.getByLabelText('SKU'), {
      target: {
        value: 'sku'
      }
    });
    fireEvent.change(screen.getByLabelText('Quantity'), {
      target: {
        value: '2.5'
      }
    });
    fireEvent.change(screen.getByLabelText('Unit price'), {
      target: {
        value: '12.3456'
      }
    });
    fireEvent.click(screen.getByRole('button', {
      name: 'Create draft order'
    }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/sales/orders', expect.objectContaining({
      organizationId: 'org',
      method: 'POST',
      body: expect.objectContaining({
        currency: 'EGP',
        items: [{
          skuId: 'sku',
          quantity: '2.5',
          unitPrice: '12.3456'
        }]
      })
    })));
    await waitFor(() => expect(window.location.hash).toBe('#sales/orders/order'));
  });
  it('preserves the payment request key when retrying a network failure', async () => {
    const detail = {
      id: 'order',
      status: 'fulfilled',
      customer_name: 'Buyer',
      location_name: 'Warehouse',
      currency: 'EGP',
      gross_total: '10',
      returned_total: '0',
      net_total: '10',
      paid_total: '0',
      balance_due: '10',
      items: [],
      payments: [],
      returns: []
    };
    apiRequest.mockImplementation((path, options) => options.method === 'POST' ? Promise.reject(new Error('Network interrupted')) : Promise.resolve({
      data: detail
    }));
    render(<SalesWorkspace organizationId="org" route="sales/orders/order" />);
    await screen.findByLabelText('Amount');
    fireEvent.change(screen.getByLabelText('Amount'), {
      target: {
        value: '10'
      }
    });
    fireEvent.click(screen.getByRole('button', {
      name: 'Record payment'
    }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', {
      name: 'Record payment'
    }));
    await waitFor(() => expect(apiRequest.mock.calls.filter(([, o]) => o.method === 'POST')).toHaveLength(2));
    const calls = apiRequest.mock.calls.filter(([, o]) => o.method === 'POST');
    expect(calls[0][1].body.idempotencyKey).toBe(calls[1][1].body.idempotencyKey);
    expect(calls[0][1].body.amount).toBe('10');
  });
  it('shows empty reports and isolates date filters from receivables', async () => {
    apiRequest.mockResolvedValue({
      data: {
        sales: [],
        returns: [],
        payments: [],
        receivables: [],
        topProducts: []
      }
    });
    render(<SalesWorkspace organizationId="org" route="reports" />);
    await screen.findByText('Sales');
    expect(screen.getByText(/Receivables show current balances/)).toBeInTheDocument();
    expect(screen.getAllByText('No activity.')).toHaveLength(5);
  });
});
