with open('src/pages/GSTR2AReconciliation.tsx', 'r') as f:
    content = f.read()

old = "variant={m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary'}{m.gstr2a?.invoice_type}"
new = "variant={(m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary')}{m.gstr2a?.invoice_type}"

if old in content:
    content = content.replace(old, new)
    with open('src/pages/GSTR2AReconciliation.tsx', 'w') as f:
        f.write(content)
    print('Fixed!')
else:
    print('Old string not found')