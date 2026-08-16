with open('src/pages/GSTR2AReconciliation.tsx', 'rb') as f:
    content = f.read()

old = b"variant={m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary'}{m.gstr2a?.invoice_type}"
new = b"variant={(m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary')}{m.gstr2a?.invoice_type}"

pos = content.find(old)
print(f'Position: {pos}')

if pos >= 0:
    print('Found!')
    content = content.replace(old, new)
    with open('src/pages/GSTR2AReconciliation.tsx', 'wb') as f:
        f.write(content)
    print('Fixed!')
else:
    print('NOT FOUND')