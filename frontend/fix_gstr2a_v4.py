with open('src/pages/GSTR2AReconciliation.tsx', 'r') as f:
    content = f.read()

old = "variant={m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary'}{m.gstr2a?.invoice_type}"
new = "variant={(m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary')}{m.gstr2a?.invoice_type}"

print(f'Old string length: {len(old)}')
print(f'Old string: {repr(old)}')

pos = content.find(old)
print(f'Position: {pos}')

if pos >= 0:
    print('Found!')
    content = content.replace(old, new)
    with open('src/pages/GSTR2AReconciliation.tsx', 'w') as f:
        f.write(content)
    print('Fixed!')
else:
    print('NOT FOUND')
    # Show what we have
    import re
    match = re.search(r'variant=\{m\.gstr2a\?\.invoice_type[^}]+\}', content)
    if match:
        pos = match.start()
        print(f'Regex match at {pos}: {repr(content[pos:pos+92])}')