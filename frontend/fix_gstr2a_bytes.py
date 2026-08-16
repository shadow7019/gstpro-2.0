with open('src/pages/GSTR2AReconciliation.tsx', 'rb') as f:
    content = f.read()

old = b"variant={m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary'}{m.gstr2a?.invoice_type}"
pos = content.find(old)
print(f'Position: {pos}')

if pos >= 0:
    print('Found in bytes!')
    new = b"variant={(m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary')}{m.gstr2a?.invoice_type}"
    content = content.replace(old, new)
    with open('src/pages/GSTR2AReconciliation.tsx', 'wb') as f:
        f.write(content)
    print('Fixed!')
else:
    print('NOT FOUND in bytes either')
    import re
    match = re.search(rb'variant=\{m\.gstr2a\?\.invoice_type[^}]+\}', content)
    if match:
        pos = match.start()
        print(f'Regex match at {pos}: {repr(content[pos:pos+92])}')