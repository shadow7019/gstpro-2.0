with open('src/pages/GSTR2AReconciliation.tsx', 'rb') as f:
    content = f.read()

import re
match = re.search(rb'variant=\{m\.gstr2a\?\.invoice_type[^}]+\}', content)
if match:
    pos = match.start()
    matched = content[pos:pos+92]
    print(f'Matched: {repr(matched)}')
    print(f'Length: {len(matched)}')
    
    # Try to replace using regex
    import re
    new_content = re.sub(
        rb'variant=\{m\.gstr2a\?\.invoice_type === \'B2B\' \? \'default\' : \'secondary\'\}\{m\.gstr2a\?\.invoice_type\}',
        b'variant={(m.gstr2a?.invoice_type === \'B2B\' ? \'default\' : \'secondary\')}{m.gstr2a?.invoice_type}',
        content
    )
    
    with open('src/pages/GSTR2AReconciliation.tsx', 'wb') as f:
        f.write(new_content)
    print('Fixed via regex!')