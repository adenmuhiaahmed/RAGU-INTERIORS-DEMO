// One receipt template used for both the on-screen preview (iframe) and printing.
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const money = (n) => Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2, minimumFractionDigits: 0 })

export function receiptHtml(sale, site = {}) {
  const when = new Date(sale.created_at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })
  const rows = sale.items.map((i) => {
    const opts = Object.values(i.variations || {}).join(', ')
    return `<tr><td colspan="2"><b>${esc(i.product_name)}</b>${opts ? `<br><small>${esc(opts)}</small>` : ''}</td></tr>
      <tr><td>${i.quantity} × ${money(i.unit_price)}</td><td class="r">${money(i.line_total)}</td></tr>`
  }).join('')
  const line = (label, value, cls = '') => `<tr class="${cls}"><td>${esc(label)}</td><td class="r">${esc(value)}</td></tr>`
  const paid = sale.payment_method === 'cash'
    ? line('Cash received', money(sale.amount_tendered)) + line('Change', money(sale.change_due))
    : ''

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(sale.reference)}</title>
<style>
  @page { size: 80mm auto; margin: 3mm; }
  * { box-sizing: border-box; }
  body { font: 13px/1.35 "Courier New", monospace; color: #000; margin: 0; padding: 10px; background: #fff; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; }
  h1 { font-size: 16px; margin: 0 0 2px; } small { color: #333; }
  table { width: 100%; border-collapse: collapse; } td { padding: 2px 0; vertical-align: top; }
  hr { border: 0; border-top: 1px dashed #000; margin: 8px 0; }
  .total td { font-size: 15px; font-weight: bold; padding-top: 4px; }
  .void { border: 2px solid #000; text-align: center; font-weight: bold; padding: 4px; margin: 6px 0; }
</style></head><body>
  <div class="c">
    <h1>${esc(site.shop_name || 'Receipt')}</h1>
    ${site.shop_address ? `<div>${esc(site.shop_address)}</div>` : ''}
    ${site.contact_phone ? `<div>Tel: ${esc(site.contact_phone)}</div>` : ''}
  </div>
  <hr>
  <div>Receipt: <b>${esc(sale.reference)}</b></div>
  <div>${esc(when)}</div>
  ${sale.cashier_name ? `<div>Served by: ${esc(sale.cashier_name)}</div>` : ''}
  ${sale.customer_name ? `<div>Customer: ${esc(sale.customer_name)}</div>` : ''}
  ${sale.status === 'voided' ? `<div class="void">VOIDED${sale.void_reason ? `<br><small>${esc(sale.void_reason)}</small>` : ''}</div>` : ''}
  <hr>
  <table>${rows}</table>
  <hr>
  <table>
    ${line('Subtotal', money(sale.subtotal))}
    ${Number(sale.discount) > 0 ? line('Discount', '-' + money(sale.discount)) : ''}
    ${line('TOTAL (KES)', money(sale.total_amount), 'total')}
    ${line('Paid by', sale.payment_label || sale.payment_method)}
    ${sale.payment_reference ? line('Ref', sale.payment_reference) : ''}
    ${paid}
  </table>
  <hr>
  <div class="c">Thank you for shopping with us!</div>
</body></html>`
}
