with open('src/pages/GSTR2AReconciliation.tsx', 'r') as f:
    content = f.read()

content = content.replace(
    "variant={m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary'}{m.gstr2a?.invoice_type}",
    "variant={(m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary')}{m.gstr2a?.invoice_type}")

with open('src/pages/GSTR2AReconciliation.tsx', 'w') as f:
    f.write(content)

print('Fixed GSTR2AReconciliation')