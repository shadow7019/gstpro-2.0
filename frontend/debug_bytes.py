with open('src/pages/GSTR2AReconciliation.tsx', 'rb') as f:
    content = f.read()

import re
match = re.search(rb'variant=\{m\.gstr2a\?\.invoice_type[^}]+\}', content)
if match:
    pos = match.start()
    matched = content[pos:pos+92]
    print(f'Regex match at {pos}: {repr(matched)}')
    print(f'Length: {len(matched)}')
    print('Bytes:', ' '.join(f'{b:02x}' for b in matched))
    
    # Show expected
    expected = b"variant={m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary'}{m.gstr2a?.invoice_type}"
    print(f'Expected: {repr(expected)}')
    print(f'Expected length: {len(expected)}')
    print('Expected bytes:', ' '.join(f'{b:02x}' for b in expected))