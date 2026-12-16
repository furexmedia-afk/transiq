var e=[`carrier_legal_name`,`carrier_mc_number`,`carrier_dot_number`,`carrier_address`,`effective_date`,`payment_terms`,`insurance_requirements`];function t(e){return e.replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`).replace(/'/g,`&#39;`)}function n(e,n){return e.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g,(e,r)=>{let i=n[r];return i==null||i===``?i===``?``:e:t(i)})}function r(e,n){return e.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g,(e,r)=>{let i=n[r];return i==null||i===``?`<mark class="missing-token">${e}</mark>`:t(i)})}var i=`The Company pays net thirty (30) calendar days from receipt of a valid, undisputed invoice after delivery, via ACH or check. Invoices must reference the load number and be accompanied by a signed proof of delivery.`,a=`Commercial general liability of at least $1,000,000 per occurrence and $2,000,000 aggregate; automobile liability of at least $1,000,000; motor truck cargo insurance of at least $100,000; workers compensation as required by law.`;function o(e){return`<!doctype html><html><head><meta charset="utf-8" />
<style>
  :root { color-scheme: light; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #111; margin: 0; padding: 28px 34px; font-size: 12.5px; line-height: 1.55; }
  h1 { font-size: 17px; margin: 0 0 6px; font-family: Arial, Helvetica, sans-serif; letter-spacing: -0.01em; }
  h2 { font-size: 12px; margin: 16px 0 4px; font-family: Arial, Helvetica, sans-serif; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid #d8d8d8; padding-bottom: 3px; }
  p { margin: 6px 0; }
  ul { margin: 6px 0 6px 20px; padding: 0; }
  li { margin: 3px 0; }
  em { color: #666; }
  mark.missing-token { background: #fde68a; color: #92400e; padding: 0 3px; border-radius: 3px; font-family: monospace; font-size: 11px; }
</style></head><body>${e}</body></html>`}export{n as a,o as i,i as n,r as o,e as r,a as t};